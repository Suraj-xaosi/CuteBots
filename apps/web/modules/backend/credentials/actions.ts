'use server'

import { prisma } from '@workspace/db'
import { ErrorCode, type ActionResult, type ProjectCredentialsView, providerSchema } from '@workspace/shared'
import { z } from 'zod'
import {
  credentialsProblem,
  encrypt,
  normalizeCredentials,
  readProjectCredentials,
  writeProjectCredentials,
} from './credential-service'
import { actionFailure } from '../shared/action-utils'

const field = (max: number) => z.string().trim().max(max).optional()

const saveCredentialsSchema = z.object({
  provider: providerSchema.or(z.literal('')).optional(),
  apiKey: field(500),
  model: field(80),
  baseUrl: field(200),
  tavilyApiKey: field(500),
  repositoryToken: field(500),
})

const CREDENTIAL_FIELDS = ['provider', 'apiKey', 'model', 'baseUrl', 'tavilyApiKey'] as const

class InputProblem extends Error {}

class ProjectCredentialsActionsService {
  async getProjectCredentials(id: string): Promise<ActionResult<ProjectCredentialsView>> {
    try {
      const cleanId = id.trim()
      const project = await prisma.project.findUnique({
        where: { id: cleanId },
        select: { github_token: true },
      })

      if (!project) return actionFailure('Load project credentials', 'Project not found', ErrorCode.TASK_NOT_FOUND)

      const credentials = (await readProjectCredentials(cleanId)) ?? {}

      return {
        ok: true,
        data: {
          provider: (credentials.provider ?? '') as ProjectCredentialsView['provider'],
          model: credentials.model ?? '',
          baseUrl: credentials.baseUrl ?? '',
          hasApiKey: Boolean(credentials.apiKey),
          hasTavilyApiKey: Boolean(credentials.tavilyApiKey),
          hasRepositoryToken: Boolean(project.github_token),
        },
      }
    } catch (error) {
      return actionFailure(
        'Load project credentials',
        error instanceof Error ? error.message : 'Unable to load project credentials'
      )
    }
  }




  async saveProjectCredentials(id: string, input: Record<string, unknown> ): Promise<ActionResult<{ saved: true }>> {
    const parsed = saveCredentialsSchema.safeParse(input)
    if (!parsed.success) {
      return actionFailure('Save project credentials', 'Project credentials are invalid')
    }

    const cleanId = id.trim()
    const patch = parsed.data

    try {
      const project = await prisma.project.findUnique({ where: { id: cleanId }, select: { id: true } })
      if (!project) return actionFailure('Save project credentials', 'Project not found', ErrorCode.TASK_NOT_FOUND)

      await prisma.$transaction(async (tx) => {
        const existing = (await readProjectCredentials(cleanId, tx)) ?? {}
        let next: Record<string, string> = { ...existing }

        if (patch.provider && patch.provider !== existing.provider) {
          delete next.apiKey
          delete next.model
          delete next.baseUrl
        }

        for (const name of CREDENTIAL_FIELDS) {
          const value = patch[name]
          if (value === undefined) continue
          if (value === '') delete next[name]
          else next[name] = value
        }

        next = normalizeCredentials(next)

        const problem = credentialsProblem({
          ...next,
          ...(patch.repositoryToken ? { repositoryToken: patch.repositoryToken } : {}),
        })
        if (problem) throw new InputProblem(problem)

        await writeProjectCredentials(cleanId, next, tx)

        if (patch.repositoryToken !== undefined) {
          await tx.project.update({
            where: { id: cleanId },
            data: { github_token: patch.repositoryToken ? encrypt(patch.repositoryToken) : null },
          })
        }
      })

      return { ok: true, data: { saved: true } }
    } catch (error) {
      if (error instanceof InputProblem) return actionFailure('Save project credentials', error.message)
      return actionFailure(
        'Save project credentials',
        error instanceof Error ? error.message : 'Unable to save project credentials'
      )
    }
  }




}

const projectCredentialsActionsService = new ProjectCredentialsActionsService()

export async function getProjectCredentials(id: string): Promise<ActionResult<ProjectCredentialsView>> {
  return projectCredentialsActionsService.getProjectCredentials(id)
}


export async function saveProjectCredentials(id: string, input: Record<string, unknown>): Promise<ActionResult<{ saved: true }>> {
  return projectCredentialsActionsService.saveProjectCredentials(id, input)
}
