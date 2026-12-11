"use server"

import { prisma } from '@workspace/db'
import {
  ErrorCode,
  ProjectProvisionStatus,
  SandboxStatus,
  type ActionResult,
  type ProjectFileEntry,
  type ProjectFilePreview,
  type SandboxStatusView,
} from '@workspace/shared'
import { z } from 'zod'
import { containers } from '../runs/agent-runtime'
import { sandboxAccessService } from './sandbox-access-service'
import { sandboxFileActionsService } from './file-actions-service'
import { provisionSandbox } from './sandbox-service'
import { actionFailure } from '../shared/action-utils'
import { cancelRun } from '../runs/actions'
import { forceFinishRun, waitForRunToFinish } from '../runs/run-control'

const projectIdSchema = z.string().trim().min(1)
const STOP_WAIT_FOR_RUN_MS = 5_000

export type Blocker = { error: string; code: ErrorCode } | null

class SandboxActionsService {
  async resolveActiveRun(project: { id: string; active_run_id: string | null; provision_status: string }, force: boolean ): Promise<Blocker> {
    if (project.provision_status === 'PROVISIONING') {
      return { error: 'Setup is still in progress. Try again when it finishes.', code: ErrorCode.TOOL_EXECUTION_FAILED }
    }

    const runId = project.active_run_id
    if (!runId) return null

    if (!force) {
      return {
        error: 'An agent run is still active. Hard stop the run to continue, or cancel.',
        code: ErrorCode.TASK_ALREADY_RUNNING,
      }
    }

    await cancelRun(runId).catch(() => null)
    await waitForRunToFinish(runId, STOP_WAIT_FOR_RUN_MS)
    await forceFinishRun(runId, project.id)
    return null
  }




  async getSandboxStatus(projectId: string): Promise<ActionResult<SandboxStatusView>> {
    const parsed = projectIdSchema.safeParse(projectId)
    if (!parsed.success) {
      return actionFailure('Get sandbox status', 'Project id is invalid', ErrorCode.TASK_NOT_FOUND)
    }

    try {
      const id = parsed.data
      const project = await prisma.project.findUnique({
        where: { id },
        select: {
          sandbox_status: true,
          provision_status: true,
          provision_error: true,
        },
      })

      if (!project) {
        return actionFailure('Get sandbox status', 'Project not found', ErrorCode.TASK_NOT_FOUND)
      }

      let status = project.sandbox_status
      if (status === 'RUNNING') {
        const attached = await sandboxAccessService.attachSandbox(id)
        if (!attached.ok) {
          status = 'STOPPED'
          await prisma.project.updateMany({
            where: { id, sandbox_status: 'RUNNING' },
            data: { sandbox_status: 'STOPPED', container_id: null },
          })
        }
      }

      return {
        ok: true,
        data: {
          status,
          provisionStatus: project.provision_status,
          error: project.provision_error ? 'Project setup failed' : null,
        },
      }
    } catch (error) {
      return actionFailure(
        'Get sandbox status',
        error instanceof Error ? error.message : 'Unable to load sandbox status'
      )
    }
  }




  async startSandbox(projectId: string ): Promise<ActionResult<{ status: string; provisionStatus: string }>> {
    const parsed = projectIdSchema.safeParse(projectId)
    if (!parsed.success) {
      return actionFailure('Start sandbox', 'Project id is invalid', ErrorCode.TASK_NOT_FOUND)
    }

    const result = await provisionSandbox(parsed.data)
    if (!result.ok) return actionFailure('Start sandbox', result.error, result.code)

    return {
      ok: true,
      data: {
        status: SandboxStatus.RUNNING,
        provisionStatus: ProjectProvisionStatus.READY,
      },
    }
  }




  async stopSandbox(projectId: string, options: { force?: boolean } = {} ): Promise<ActionResult<{ status: string }>> {
    const parsed = projectIdSchema.safeParse(projectId)
    if (!parsed.success) {
      return actionFailure('Stop sandbox', 'Project id is invalid', ErrorCode.TASK_NOT_FOUND)
    }

    try {
      const id = parsed.data
      const project = await prisma.project.findUnique({
        where: { id },
        select: { active_run_id: true, provision_status: true },
      })
      if (!project) return actionFailure('Stop sandbox', 'Project not found', ErrorCode.TASK_NOT_FOUND)

      const blocker = await this.resolveActiveRun({ id, ...project }, options?.force === true)
      if (blocker) return actionFailure('Stop sandbox', blocker.error, blocker.code)

      const result = await containers.stop(id)
      if (!result.ok) {
        return actionFailure('Stop sandbox', 'Unable to stop project sandbox', ErrorCode.CONTAINER_NOT_FOUND)
      }

      await prisma.project.update({
        where: { id },
        data: { sandbox_status: 'STOPPED', container_id: null },
      })

      return { ok: true, data: { status: 'STOPPED' } }
    } catch (error) {
      return actionFailure('Stop sandbox', error instanceof Error ? error.message : 'Unable to stop sandbox')
    }
  }




  async destroySandbox(projectId: string, options: { force?: boolean } = {} ): Promise<ActionResult<{ status: string }>> {
    const parsed = projectIdSchema.safeParse(projectId)
    if (!parsed.success) {
      return actionFailure('Destroy sandbox', 'Project id is invalid', ErrorCode.TASK_NOT_FOUND)
    }

    try {
      const id = parsed.data
      const project = await prisma.project.findUnique({
        where: { id },
        select: { active_run_id: true, provision_status: true },
      })
      if (!project) return actionFailure('Destroy sandbox', 'Project not found', ErrorCode.TASK_NOT_FOUND)

      const blocker = await this.resolveActiveRun({ id, ...project }, options?.force === true)
      if (blocker) return actionFailure('Destroy sandbox', blocker.error, blocker.code)

      await prisma.project.update({ where: { id }, data: { sandbox_status: 'DESTROYING' } })

      const result = await containers.destroy(id)
      if (!result.ok) {
        await prisma.project
          .update({
            where: { id },
            data: { sandbox_status: containers.get(id).ok ? 'RUNNING' : 'STOPPED' },
          })
          .catch(() => null)
        return actionFailure('Destroy sandbox', 'Unable to destroy project sandbox', ErrorCode.CONTAINER_EXEC_FAILED)
      }

      await prisma.project.update({
        where: { id },
        data: {
          sandbox_status: 'STOPPED',
          container_id: null,
          provision_status: 'PENDING',
          provision_error: null,
        },
      })

      return { ok: true, data: { status: 'STOPPED' } }
    } catch (error) {
      return actionFailure('Destroy sandbox', error instanceof Error ? error.message : 'Unable to destroy sandbox')
    }
  }




}

const sandboxActionsService = new SandboxActionsService()

export async function getSandboxStatus(projectId: string): Promise<ActionResult<SandboxStatusView>> {
  return sandboxActionsService.getSandboxStatus(projectId)
}


export async function startSandbox(projectId: string): Promise<ActionResult<{ status: string; provisionStatus: string }>> {
  return sandboxActionsService.startSandbox(projectId)
}


export async function stopSandbox(projectId: string, options: { force?: boolean } = {}): Promise<ActionResult<{ status: string }>> {
  return sandboxActionsService.stopSandbox(projectId, options)
}


export async function destroySandbox(projectId: string, options: { force?: boolean } = {}): Promise<ActionResult<{ status: string }>> {
  return sandboxActionsService.destroySandbox(projectId, options)
}


export async function listProjectFiles(projectId: string, directory = '.'): Promise<ActionResult<{ entries: ProjectFileEntry[]; hasmore: boolean }>> {
  return sandboxFileActionsService.listProjectFiles(projectId, directory)
}


export async function readProjectFile(projectId: string, filePath: string): Promise<ActionResult<ProjectFilePreview>> {
  return sandboxFileActionsService.readProjectFile(projectId, filePath)
}
