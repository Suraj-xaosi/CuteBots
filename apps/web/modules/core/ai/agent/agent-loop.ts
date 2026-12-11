import { END, START, StateGraph } from "@langchain/langgraph"
import { AgentRunStatus, type LLMProvider } from "@workspace/shared"
import { redactTextSecrets } from "../context-memory/secret-redaction"
import type { Sandbox } from "../../sandbox/types/index"
import type { ToolRegistry } from "../../tools/types/index"
import type {
  AgentChannel,
  AgentRunContext,
  AgentRunPersistence,
} from "./agent-types"
import { toLLMMessage } from "./agent-loop-utils"
import { repairToolHistory } from "../context-memory/agent-loop-history"
import { callAgentModel } from "./agent-loop-model"
import { publishRunStatus } from "./agent-loop-persistence"
import {
  AgentRunGraphState,
  MAX_ITERATIONS,
} from "./agent-loop-state"
import { executeAgentTools } from "./agent-loop-tools"

export class AgentLoop {
  private controller: AbortController | undefined
  private activeRunId: string | undefined
  private stopped = false

  constructor(private readonly persistence: AgentRunPersistence, private readonly provider: LLMProvider, private readonly tools: ToolRegistry, private readonly sandbox: Sandbox, private readonly channel?: AgentChannel ) {}


  async run(context: AgentRunContext): Promise<void> {
    if (this.activeRunId) {
      throw new Error(`Agent already owns run ${this.activeRunId}`)
    }

    this.activeRunId = context.runId
    this.controller = new AbortController()
    if (this.stopped) this.controller.abort()

    let commandCleanupComplete = false
    try {
      const started = await publishRunStatus(
        this.persistence,
        this.channel,
        context.runId,
        AgentRunStatus.RUNNING,
        { info: "Agent run started" }
      )
      if (!started) return

      const loaded = await this.persistence.loadConversationMessages(
        context.conversationId
      )
      if (!loaded.ok) throw new Error(loaded.error)
      const messages = repairToolHistory(
        loaded.data.flatMap((stored) => {
          try {
            return [toLLMMessage(stored)]
          } catch (error) {
            console.warn("Skipping unreadable stored message", { runId: context.runId, error })
            return []
          }
        })
      )
      if (!messages.some((message) => message.role === "user")) {
        throw new Error(
          "Cannot start an agent run: the conversation has no user message"
        )
      }

      const result = await this.buildGraph(context).invoke(
        { messages, response: null, iteration: 0 },
        {
          signal: this.controller.signal,
          recursionLimit: MAX_ITERATIONS * 2 + 1,
        }
      )

      const commandCleanup = await this.sandbox.cancelRunCommands(context.runId)
      if (!commandCleanup.ok) {
        throw new Error(
          `Unable to stop outstanding sandbox commands: ${commandCleanup.error}`
        )
      }
      commandCleanupComplete = true

      if (this.controller.signal.aborted) {
        await publishRunStatus(
          this.persistence,
          this.channel,
          context.runId,
          AgentRunStatus.INTERRUPTED,
          {
            reason: "Agent run interrupted",
            info: "Agent run interrupted; conversation history is preserved",
          }
        )
        return
      }

      const finalMessage = result.messages.at(-1)
      if (
        !finalMessage ||
        finalMessage.role !== "assistant" ||
        !finalMessage.content.trim()
      ) {
        throw new Error("The agent finished without a final response")
      }

      const summary = redactTextSecrets(finalMessage.content)
      await this.channel?.sendMessage(summary)
      const savedSummary = await this.persistence.updateRunSummary(
        context.runId,
        summary
      )
      if (!savedSummary.ok) throw new Error(savedSummary.error)
      await publishRunStatus(
        this.persistence,
        this.channel,
        context.runId,
        AgentRunStatus.DONE,
        { info: "Agent run completed" }
      )
    } catch (error) {
      let reason = error instanceof Error ? error.message : "Agent run failed"
      if (!commandCleanupComplete) {
        try {
          const commandCleanup = await this.sandbox.cancelRunCommands(context.runId)
          if (!commandCleanup.ok) {
            reason += `; unable to stop outstanding sandbox commands: ${commandCleanup.error}`
          } else {
            commandCleanupComplete = true
          }
        } catch (cleanupError) {
          const cleanupReason =
            cleanupError instanceof Error
              ? cleanupError.message
              : "unknown sandbox command cleanup error"
          reason += `; unable to stop outstanding sandbox commands: ${cleanupReason}`
        }
      }

      const status = this.controller.signal.aborted
        ? AgentRunStatus.INTERRUPTED
        : AgentRunStatus.FAILED
      await publishRunStatus(
        this.persistence,
        this.channel,
        context.runId,
        status,
        {
          reason,
          ...(status === AgentRunStatus.INTERRUPTED ? { info: reason } : {}),
        }
      )
    } finally {
      this.controller = undefined
      this.activeRunId = undefined
    }
  }




  stop(): void {
    this.stopped = true
    this.controller?.abort()
  }




  private buildGraph(context: AgentRunContext) {
    return new StateGraph(AgentRunGraphState)
      .addNode("model", (state) =>
        callAgentModel(context, state, {
          provider: this.provider,
          tools: this.tools,
          persistence: this.persistence,
          channel: this.channel,
          signal: this.controller?.signal,
        })
      )
      .addNode("tools", (state) =>
        executeAgentTools(context, state, {
          tools: this.tools,
          sandbox: this.sandbox,
          persistence: this.persistence,
          channel: this.channel,
          signal: this.controller?.signal,
        })
      )
      .addEdge(START, "model")
      .addConditionalEdges(
        "model",
        (state) => (state.response?.tool_calls.length ? "tools" : "done"),
        { tools: "tools", done: END }
      )
      .addEdge("tools", "model")
      .compile()
  }




}
