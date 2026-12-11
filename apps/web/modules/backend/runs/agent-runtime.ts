import 'server-only'

import {
  AgentLoop,
  AgentLoopManager,
  ContainerManager,
  HumanReplyInbox,
  LLMClient,
  ToolRegistry,
  UIChannel,
  isCommandFailure,
  publishRunStatus,
  type AgentExecutor,
  type AgentRunContext,
  type Sandbox,
} from '@workspace/core'
import { prisma } from '@workspace/db'
import { AgentRunStatus, ErrorCode, isProviderName, isTerminalAgentRunStatus, type Result } from '@workspace/shared'
import { decrypt, hasUsableCredentials, readProjectCredentials } from '../credentials/credential-service'
import { persistence } from './agent-persistence'
import { RunEventBroker } from './run-event-broker'

const BRANCH_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/

const globalForRuntime = globalThis as unknown as {
  __cutebotsRuntime?: ReturnType<AgentRuntimeService['createRuntime']>
}

class AgentRuntimeService {
  createRuntime() {
    const events = new RunEventBroker(persistence)
    const replies = new HumanReplyInbox()
    const containers = ContainerManager.getInstance()
    const runs = AgentLoopManager.getInstance((context) => this.createExecutor(context, { events, replies }))
    return { events, replies, containers, runs }
  }




  async getSandbox(projectId: string): Promise<Result<Sandbox>> {
    const cleanId = projectId.trim()
    if (!cleanId) return { ok: false, error: 'Project id is missing', code: ErrorCode.TASK_NOT_FOUND }

    const sandbox = containers.get(cleanId)
    if (sandbox.ok) return sandbox

    const recovered = await containers.recover(cleanId)
    if (recovered.ok) return containers.get(cleanId)

    return containers.create(cleanId)
  }




  async ensureWorkingBranch(sandbox: Sandbox, branchName: string): Promise<string | null> {
    if (!BRANCH_PATTERN.test(branchName) || branchName.split('/').some((part) => part === '.' || part === '..')) {
      return `Working branch name "${branchName}" is not valid.`
    }

    const result = await sandbox.exec(
      `git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0; ` +
        `git checkout '${branchName}' >/dev/null 2>&1 || git checkout -b '${branchName}'`
    )
    if (!result.ok) return result.error
    if (isCommandFailure(result.data)) return result.data
    return null
  }




  createExecutor(context: AgentRunContext, deps: { events: RunEventBroker; replies: HumanReplyInbox } ): AgentExecutor {
    const runtimeService = this
    let loop: AgentLoop | undefined
    let stopped = false

    const note = async (type: 'warn' | 'error', content: string) => {
      try {
        const saved = await persistence.appendRunLog({ runId: context.runId, type, content })
        if (saved.ok) deps.events.publish(saved.data)
      } catch (error) {
        console.error('Unable to write run note', { runId: context.runId, error })
      }
    }

    const failRun = async (reason: string) => {
      await publishRunStatus(
        persistence,
        { sendLog: async (event) => deps.events.publish(event) },
        context.runId,
        AgentRunStatus.FAILED,
        { reason }
      ).catch((error) => {
        console.error('Unable to mark the run as failed', { runId: context.runId, error })
      })
    }

    return {
      async run() {
        try {
          const [project, credentials, sandboxResult] = await Promise.all([
            prisma.project.findUnique({ where: { id: context.projectId } }),
            readProjectCredentials(context.projectId),
            runtimeService.getSandbox(context.projectId),
          ])

          if (!project) return void (await failRun('Project not found'))
          if (!sandboxResult.ok) return void (await failRun(`Sandbox unavailable: ${sandboxResult.error}`))
          if (!credentials || !hasUsableCredentials(credentials) || !isProviderName(credentials.provider)) {
            return void (await failRun('Provider credentials are missing or invalid. Check project settings.'))
          }

          const sandbox = sandboxResult.data as Sandbox
          const branchName = context.branchName ?? `agent/${context.conversationId}`

          const branchProblem = await runtimeService.ensureWorkingBranch(sandbox, branchName)
          if (branchProblem) {
            await note('warn', `Could not switch to the working branch: ${branchProblem}`)
          }

          const llm = new LLMClient({
            provider: credentials.provider,
            apiKey: credentials.apiKey,
            model: credentials.model,
            baseUrl: credentials.baseUrl,
          })

          const channel = new UIChannel(
            context.runId,
            persistence,
            (event) => deps.events.publish(event),
            deps.replies
          )

          const tools = new ToolRegistry({
            humanInteraction: channel,
            ...(project.repo_url
              ? {
                  githubPush: {
                    token: project.github_token ? decrypt(project.github_token) : undefined,
                    repositoryUrl: project.repo_url,
                    branchName,
                  },
                }
              : {}),
            ...(credentials.tavilyApiKey ? { tavilyApiKey: credentials.tavilyApiKey } : {}),
          })

          loop = new AgentLoop(persistence, llm, tools, sandbox, channel)
          if (stopped) loop.stop()
          await loop.run(context)
        } catch (error) {
          console.error('Agent run crashed', { runId: context.runId, error })
          await failRun(error instanceof Error ? error.message : 'Run crashed unexpectedly')
        } finally {
          try {
            const row = await prisma.agentRun.findUnique({
              where: { id: context.runId },
              select: { status: true },
            })
            if (row && !isTerminalAgentRunStatus(row.status)) {
              await failRun('Run ended without a final status')
            }
          } catch (error) {
            console.error('Run safety net failed', { runId: context.runId, error })
          }
        }
      }




,

      stop() {
        stopped = true
        loop?.stop()
      }




,
    }
  }




}

const agentRuntimeService = new AgentRuntimeService()

const runtime = (globalForRuntime.__cutebotsRuntime ??= agentRuntimeService.createRuntime())

export const events = runtime.events
export const replies = runtime.replies
export const containers = runtime.containers
export const runs = runtime.runs

export async function getSandbox(projectId: string): Promise<Result<Sandbox>> {
  return agentRuntimeService.getSandbox(projectId)
}
