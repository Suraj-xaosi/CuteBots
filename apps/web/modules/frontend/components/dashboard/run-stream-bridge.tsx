"use client"

import { useCurrentRun } from "../../hooks/use-conversation"
import { useRunStream } from "../../hooks/use-run-stream"
import { useActiveConversationId } from "../../hooks/use-selection"

export function RunStreamBridge() {
  const conversationId = useActiveConversationId()
  const { run, isActive } = useCurrentRun(conversationId)

  useRunStream({ conversationId, runId: run?.id ?? null, enabled: isActive })

  return null
}
