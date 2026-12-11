import {
  isActiveAgentRunStatus,
  isAgentRunStatus,
  type ActivityItem,
  type AgentRunStatusValue,
  type ConversationDetails,
  type ConversationItem,
  type RunItem,
} from "@workspace/shared"

const MAX_ACTIVITY_ITEMS = 500

export function appendActivity(list: ActivityItem[] | undefined, item: ActivityItem ): ActivityItem[] {
  const current = list ?? []
  if (current.some((existing) => existing.id === item.id)) return current
  return [...current, item].slice(-MAX_ACTIVITY_ITEMS)
}




export function withRunPatch(conversation: ConversationDetails, runId: string, patch: Partial<RunItem> ): ConversationDetails {
  return {
    ...conversation,
    runs: conversation.runs.map((run) =>
      run.id === runId ? { ...run, ...patch } : run
    ),
  }
}




export function withAssistantMessage(conversation: ConversationDetails, runId: string, item: ActivityItem ): ConversationDetails {
  const id = `live-${item.id}`
  if (conversation.messages.some((message) => message.id === id))
    return conversation

  return {
    ...conversation,
    messages: [
      ...conversation.messages,
      {
        id,
        role: "assistant",
        content: item.content,
        runId,
        createdAt: item.createdAt,
      },
    ],
  }
}




export function withConversationRunStatus(list: ConversationItem[] | undefined, conversationId: string, runId: string, status: AgentRunStatusValue ): ConversationItem[] | undefined {
  if (!list) return list

  return list.map((item) => {
    if (item.id !== conversationId) return item

    const latest = item.latestRun
    if (latest && latest.id === runId) {
      return { ...item, latestRun: { ...latest, status } }
    }
    if (latest && isActiveAgentRunStatus(latest.status)) return item

    return {
      ...item,
      latestRun: { id: runId, status, summary: null, createdAt: new Date() },
    }
  })
}




export function statusFromEventContent(content: string): AgentRunStatusValue | null {
  const word = content.trim()
  return isAgentRunStatus(word) ? word : null
}
