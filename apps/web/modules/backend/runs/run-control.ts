import 'server-only'

import { prisma } from '@workspace/db'
import { publishRunStatus } from '@workspace/core'
import { AgentRunStatus, isTerminalAgentRunStatus } from '@workspace/shared'
import { persistence } from './agent-persistence'
import { events } from './agent-runtime'

class RunControlService {
  async waitForRunToFinish(runId: string, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs

    while (Date.now() < deadline) {
      const run = await prisma.agentRun.findUnique({
        where: { id: runId },
        select: { status: true },
      })

      if (!run || isTerminalAgentRunStatus(run.status)) return
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }




  async forceFinishRun(runId: string, projectId: string, reason = 'Run stopped by user') {
    try {
      const run = await prisma.agentRun.findUnique({
        where: { id: runId },
        select: { status: true },
      })

      if (run && !isTerminalAgentRunStatus(run.status)) {
        await publishRunStatus(
          persistence,
          { sendLog: async (event) => events.publish(event) },
          runId,
          AgentRunStatus.INTERRUPTED,
          { reason, info: reason },
        )
      }
    } finally {
      await prisma.project.updateMany({
        where: { id: projectId, active_run_id: runId },
        data: { active_run_id: null },
      })
    }
  }




}

const runControlService = new RunControlService()

export async function waitForRunToFinish(runId: string, timeoutMs: number) {
  return runControlService.waitForRunToFinish(runId, timeoutMs)
}


export async function forceFinishRun(runId: string, projectId: string, reason = 'Run stopped by user') {
  return runControlService.forceFinishRun(runId, projectId, reason)
}
