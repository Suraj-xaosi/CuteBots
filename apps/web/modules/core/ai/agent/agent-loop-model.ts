import type {
  LLMMessage,
  LLMProvider,
} from "@workspace/shared"
import type { ToolRegistry } from "../../tools/types/index"
import type {
  AgentChannel,
  AgentRunContext,
  AgentRunPersistence,
} from "./agent-types"
import {
  publishRunLog,
  saveRunMessage,
} from "./agent-loop-persistence"
import type { AgentRunGraphStateType } from "./agent-loop-state"
import { MAX_ITERATIONS } from "./agent-loop-state"
import { codingSystemPrompt } from "./agent-loop-utils"
import { chatWithRateLimitRetry } from "./rate-limit-retry"
import { fitToContext } from "../context-memory/agent-loop-history"

export async function callAgentModel(context: AgentRunContext, state: AgentRunGraphStateType, { provider, tools, persistence, channel, signal, }: { provider: LLMProvider; tools: ToolRegistry; persistence: AgentRunPersistence; channel?: AgentChannel; signal?: AbortSignal }) {
  if (signal?.aborted) throw new Error("Agent run cancelled")
  if (state.iteration >= MAX_ITERATIONS) {
    throw new Error(
      `The agent used its ${MAX_ITERATIONS}-step limit for one run. Your work is kept; send "continue" to carry on.`
    )
  }

  await publishRunLog(
    persistence,
    channel,
    context.runId,
    "thinking",
    `Agent iteration ${state.iteration + 1}`
  )

  const toolDefinitions = tools.definitions()
  const systemPrompt = codingSystemPrompt(
    context.runId,
    context.branchName,
    context.projectContext,
    toolDefinitions
  )
  const promptMessages = await fitToContext(provider, state.messages, {
    systemPrompt,
    tools: toolDefinitions,
  })
  let tokenWrites = Promise.resolve()
  let tokenWriteFailed = false
  let tokenBuffer = ""
  let lastTokenFlush = Date.now()

  const flushTokens = () => {
    if (!tokenBuffer) return
    const content = tokenBuffer
    tokenBuffer = ""
    lastTokenFlush = Date.now()
    tokenWrites = tokenWrites.then(async () => {
      if (tokenWriteFailed) return
      try {
        await publishRunLog(
          persistence,
          channel,
          context.runId,
          "assistant_delta",
          content
        )
      } catch (error) {
        tokenWriteFailed = true
        console.warn("Live token updates stopped", { runId: context.runId, error })
      }
    })
  }

  const responseRequest = chatWithRateLimitRetry(
    provider,
    promptMessages,
    toolDefinitions,
    systemPrompt,
    signal,
    (message) =>
      publishRunLog(persistence, channel, context.runId, "warn", message),
    (token) => {
      tokenBuffer += token
      if (tokenBuffer.length >= 200 || Date.now() - lastTokenFlush >= 150) {
        flushTokens()
      }
    }
  )

  let response: Awaited<typeof responseRequest>
  try {
    response = await responseRequest
  } finally {
    flushTokens()
    await tokenWrites
  }
  if (!response.ok) throw new Error(response.error)
  if (response.data.finish_reason === "length") {
    throw new Error("The model response reached its output token limit")
  }
  if (response.data.finish_reason === "error") {
    throw new Error("The model returned an unsuccessful response")
  }

  const assistantMessage: LLMMessage = {
    role: "assistant",
    content: response.data.content ?? "",
    ...(response.data.tool_calls.length
      ? { tool_calls: response.data.tool_calls }
      : {}),
  }
  await saveRunMessage(persistence, context, assistantMessage)

  return {
    messages: [...state.messages, assistantMessage],
    response: response.data,
    iteration: state.iteration + 1,
  }
}
