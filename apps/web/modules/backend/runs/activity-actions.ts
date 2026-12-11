'use server'

import { prisma } from '@workspace/db'
import { redactTextSecrets } from '@workspace/core'
import { ErrorCode, type ActionResult, type ActivityItem } from '@workspace/shared'
import { actionFailure } from '../shared/action-utils'

class RunActivityService {
  async getRunActivity(runId: string): Promise<ActionResult<ActivityItem[]>> {
    try {
      const logs = await prisma.agentLog.findMany(
        {
          where: { run_id: runId, type: { not: 'assistant_delta' } },
          orderBy: { id: 'desc' },
          take: 100,
        }
      )

      const data: ActivityItem[] = logs.reverse().map(
        (log) => (
          {
            id: log.id,
            runId: log.run_id,
            type: log.type as ActivityItem['type'],
            content: redactTextSecrets(log.content),
            createdAt: log.created_at,
          }
        )
      )

      return { ok: true, data }
    }
    catch (error) {
      return actionFailure(
        'Load run activity',
        error instanceof Error ? error.message : 'Unable to load run activity',
        ErrorCode.TOOL_EXECUTION_FAILED
      )
    }
  }




}

const runActivityService = new RunActivityService()

export async function getRunActivity(runId: string): Promise<ActionResult<ActivityItem[]>> {
  return runActivityService.getRunActivity(runId)
}
