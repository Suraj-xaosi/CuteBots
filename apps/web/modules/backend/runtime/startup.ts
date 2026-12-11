import 'server-only'

import { prisma } from '@workspace/db'
import { containers, runs } from '../runs/agent-runtime'
import { assertCredentialsConfigured } from '../credentials/credential-service'
import { forceFinishRun, waitForRunToFinish } from '../runs/run-control'

const globalForBoot = globalThis as unknown as { __cutebotsBooted?: boolean }

export const recoverProjectSandboxes = recoverOnBoot

class ApplicationStartupService {
  async step(name: string, work: () => Promise<void>) {
    try {
      await work()
    } catch (error) {
      console.error(`[boot] ${name} failed`, error)
    }
  }




  async recoverOnBoot() {
    if (globalForBoot.__cutebotsBooted) return
    globalForBoot.__cutebotsBooted = true

    await this.step('check configuration', async () => {
      try {
        assertCredentialsConfigured()
      } catch (error) {
        console.error(
          `[boot] ${error instanceof Error ? error.message : 'Credentials key is not configured'}. ` +
            'Saving or reading API keys will not work until this is fixed.'
        )
      }
    })

    await this.step('interrupt leftover runs', async () => {
      const leftovers = await prisma.agentRun.findMany({
        where: { status: { in: ['QUEUED', 'RUNNING', 'WAITING_FOR_INPUT', 'AWAITING_APPROVAL'] } },
        select: { id: true },
      })

      if (leftovers.length > 0) {
        const ids = leftovers.map((run) => run.id)
        await prisma.$transaction([
          prisma.agentLog.createMany({
            data: ids.flatMap((run_id) => [
              {
                run_id,
                type: 'info',
                content: 'Run interrupted because the server restarted. Your conversation is kept; send a message to continue.',
              },
              { run_id, type: 'status', content: 'INTERRUPTED' },
            ]),
          }),
          prisma.agentLog.deleteMany({ where: { run_id: { in: ids }, type: 'assistant_delta' } }),
          prisma.agentRun.updateMany({
            where: { id: { in: ids } },
            data: { status: 'INTERRUPTED', fail_reason: 'Server restarted while the run was active', completed_at: new Date() },
          }),
        ])
        console.warn(`[boot] interrupted ${ids.length} leftover run(s)`)
      }

      await prisma.project.updateMany({ where: { active_run_id: { not: null } }, data: { active_run_id: null } })
    })

    await this.step('reset interrupted setup', async () => {
      await prisma.project.updateMany({
        where: { provision_status: 'PROVISIONING' },
        data: {
          provision_status: 'FAILED',
          provision_error: 'Setup was interrupted by a restart. Press Start to try again.',
        },
      })
      await prisma.project.updateMany({
        where: { sandbox_status: { in: ['STARTING', 'DESTROYING'] } },
        data: { sandbox_status: 'STOPPED' },
      })
    })

    await this.step('remove stale containers', async () => {
      const projects = await prisma.project.findMany({ select: { id: true } })
      const cleaned = await containers.cleanupStale(new Set(projects.map((project) => project.id)))
      if (!cleaned.ok) console.warn('[boot] stale container cleanup skipped:', cleaned.error)
    })
  }




  async gracefullyStopRuns() {
    const projects = await prisma.project.findMany({
      where: { active_run_id: { not: null } },
      select: { id: true, active_run_id: true },
    })

    await Promise.all(
      projects.map(async ({ id, active_run_id: runId }) => {
        if (!runId) return

        try {
          await runs.cancel(runId)

          const sandbox = containers.get(id)
          if (sandbox.ok) {
            await sandbox.data.cancelRunCommands(runId).catch(() => null)
          }

          await waitForRunToFinish(runId, 2_000)
          await forceFinishRun(runId, id, 'Run interrupted during graceful server shutdown')
        } catch (error) {
          console.error('Graceful stop failed', { projectId: id, runId, error })
        }
      })
    )
  }




}

const applicationStartupService = new ApplicationStartupService()

export async function recoverOnBoot() {
  return applicationStartupService.recoverOnBoot()
}


export async function gracefullyStopRuns() {
  return applicationStartupService.gracefullyStopRuns()
}
