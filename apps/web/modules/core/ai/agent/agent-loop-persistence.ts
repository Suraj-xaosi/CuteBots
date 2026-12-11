import { AgentRunStatus, type LLMMessage } from "@workspace/shared"
import { redactTextSecrets } from "../context-memory/secret-redaction"
import type {
  AgentChannel,
  AgentRunContext,
  AgentRunLogType,
  AgentRunPersistence,
} from "./agent-types"

type LogChannel = Pick<AgentChannel, "sendLog">

export async function setRunStatus(persistence: AgentRunPersistence, runId: string, status: AgentRunStatus, reason?: string ): Promise<boolean> {
  const result = await persistence.updateRunStatus(runId, status, reason)
  if (!result.ok) throw new Error(result.error)
  return result.data.applied
}




export async function publishRunLog(persistence: AgentRunPersistence, channel: LogChannel | undefined, runId: string, type: AgentRunLogType, content: string ) {
  const result = await persistence.appendRunLog({ runId, type, content })
  if (!result.ok) throw new Error(result.error)
  await channel?.sendLog(result.data)
}




export async function publishRunStatus(persistence: AgentRunPersistence, channel: LogChannel | undefined, runId: string, status: AgentRunStatus, options: { reason?: string; info?: string } = {} ): Promise<boolean> {
  const note: { type: AgentRunLogType; content: string } | null =
    status === AgentRunStatus.FAILED && options.reason
      ? { type: "error", content: options.reason }
      : options.info
        ? { type: "info", content: options.info }
        : null

  if (note) {
    try {
      await publishRunLog(persistence, channel, runId, note.type, note.content)
    } catch (error) {
      console.warn("Could not write the run note", { runId, error })
    }
  }

  const applied = await setRunStatus(persistence, runId, status, options.reason)
  if (!applied) return false

  try {
    await publishRunLog(persistence, channel, runId, "status", status)
  } catch (error) {
    console.warn("Could not send the status event", { runId, status, error })
  }
  return true
}




export async function saveRunMessage(persistence: AgentRunPersistence, context: AgentRunContext, message: LLMMessage ) {
  if (
    message.role === "assistant" &&
    !message.content.trim() &&
    !message.tool_calls?.length
  ) {
    return
  }

  const saved = await persistence.appendConversationMessage({
    conversationId: context.conversationId,
    runId: context.runId,
    role: message.role,
    content: redactTextSecrets(message.content),
    ...(message.role === "assistant" && message.tool_calls?.length
      ? {
          toolCallsJson: JSON.stringify(message.tool_calls),
        }
      : {}),
    ...(message.role === "tool" ? { toolCallId: message.tool_call_id } : {}),
  })
  if (!saved.ok) throw new Error(saved.error)
}
