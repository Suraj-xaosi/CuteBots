import { ErrorCode, type ActionResult, type ProjectFileEntry, type ProjectFilePreview } from '@workspace/shared'
import { z } from 'zod'
import { sandboxAccessService } from './sandbox-access-service'
import { actionFailure } from '../shared/action-utils'

const projectIdSchema = z.string().trim().min(1)
const pathSchema = z.string().trim().min(1).max(4_096)
const HIDDEN_ENTRIES = new Set(['.git', 'node_modules'])
const MAX_PREVIEW_CHARS = 200_000

export class SandboxFileActionsService {
  async listProjectFiles(projectId: string, directory = '.' ): Promise<ActionResult<{ entries: ProjectFileEntry[]; hasmore: boolean }>> {
      const parsedId = projectIdSchema.safeParse(projectId)
      if (!parsedId.success) {
        return actionFailure('List project files', 'Project id is invalid', ErrorCode.TASK_NOT_FOUND)
      }
      const parsedDir = pathSchema.safeParse(directory || '.')
      if (!parsedDir.success) {
        return actionFailure('List project files', 'Directory path is invalid')
      }

      try {
        const sandbox = await sandboxAccessService.requireRunningSandbox(parsedId.data)
        if (!sandbox.ok) return actionFailure('List project files', sandbox.error, sandbox.code)

        const listing = await sandbox.data.listDirectory(parsedDir.data)
        if (!listing.ok) return actionFailure('List project files', 'Unable to list project files')

        const base = parsedDir.data === '.' ? '' : `${parsedDir.data.replace(/\/+$/, '')}/`
        const entries: ProjectFileEntry[] = listing.data
          .filter((entry) => !HIDDEN_ENTRIES.has(entry.name))
          .map((entry): ProjectFileEntry => {
            const type: ProjectFileEntry['type'] =
              entry.kind === 'directory' ? 'directory' : entry.kind === 'symlink' ? 'symlink' : 'file';

            return {
              name: entry.name,
              path: `${base}${entry.name}`,
              type,
              size: entry.size,
              modifiedAt: entry.modifiedAtMs,
            }
          })
          .sort((a, b) =>
            a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1
          )

        return { ok: true, data: { entries, hasmore: listing.data.length >= 500 } }
      } catch (error) {
        return actionFailure('List project files', error instanceof Error ? error.message : 'Unable to list project files')
      }
    }




  async readProjectFile(projectId: string, filePath: string ): Promise<ActionResult<ProjectFilePreview>> {
      const parsedId = projectIdSchema.safeParse(projectId)
      if (!parsedId.success) {
        return actionFailure('Read project file', 'Project id is invalid', ErrorCode.TASK_NOT_FOUND)
      }
      const parsedPath = pathSchema.safeParse(filePath)
      if (!parsedPath.success) {
        return actionFailure('Read project file', 'File path is invalid')
      }

      try {
        const sandbox = await sandboxAccessService.requireRunningSandbox(parsedId.data)
        if (!sandbox.ok) return actionFailure('Read project file', sandbox.error, sandbox.code)

        const content = await sandbox.data.readFile(parsedPath.data)
        if (!content.ok) return actionFailure('Read project file', 'Unable to read project file')

        const text = content.data
        if (text.includes('\u0000')) {
          return actionFailure('Read project file', 'Binary files cannot be previewed')
        }

        const truncated = text.length > MAX_PREVIEW_CHARS
        return {
          ok: true,
          data: {
            path: parsedPath.data,
            size: Buffer.byteLength(text, 'utf8'),
            content: truncated ? `${text.slice(0, MAX_PREVIEW_CHARS)}\n\n… [preview truncated]` : text,
          },
        }
      } catch (error) {
        return actionFailure('Read project file', error instanceof Error ? error.message : 'Unable to read project file')
      }
    }




}

export const sandboxFileActionsService = new SandboxFileActionsService()
