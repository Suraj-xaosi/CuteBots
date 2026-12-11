"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AgentRunStatus, isActiveAgentRunStatus } from "@workspace/shared"
import { updateConversation } from "@workspace/backend/conversations/actions"
import { cancelRun, replyToRun, submitMessage } from "@workspace/backend/runs/actions"
import { withRunPatch } from "./conversation-cache"
import { conversationQuery, conversationsQuery } from "./queries"
import { phaseOf } from "./run-phase"
import { unwrapVoid } from "./unwrap"
import { useSelectedProjectId } from "@/hooks/use-selection"

export function useConversation(conversationId: string | null) {
  return useQuery(conversationQuery(conversationId))
}


export function useCurrentRun(conversationId: string | null) {
  const { data } = useConversation(conversationId)
  const run = data?.runs[0] ?? null
  return { run, isActive: run !== null && isActiveAgentRunStatus(run.status) }
}




export function useRunPhase(conversationId: string | null) {
  const { run } = useCurrentRun(conversationId)
  return { run, phase: phaseOf(run?.status) }
}




export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient()
  const projectId = useSelectedProjectId()
  const { data: conversation } = useConversation(conversationId)

  const run = conversation?.runs[0]
  const waitingRunId = run?.status === AgentRunStatus.WAITING_FOR_INPUT ? run.id : null
  const needsTitle = !conversation?.title

  return useMutation({
    mutationFn: async (content: string) => {
      if (waitingRunId) {
        await unwrapVoid(replyToRun(waitingRunId, content))
        return
      }
      await unwrapVoid(submitMessage(conversationId, content))
      if (needsTitle) {
        await updateConversation(conversationId, content.slice(0, 48)).catch(() => undefined)
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationQuery(conversationId).queryKey }),
        queryClient.invalidateQueries({ queryKey: conversationsQuery(projectId).queryKey }),
      ]),
  })
}




export function useCancelRun(conversationId: string | null) {
  const queryClient = useQueryClient()
  const key = conversationQuery(conversationId).queryKey

  return useMutation({
    mutationFn: (runId: string) => unwrapVoid(cancelRun(runId)),
    onSuccess: (_result, runId) => {
      queryClient.setQueryData(key, (previous) =>
        previous ? withRunPatch(previous, runId, { status: AgentRunStatus.INTERRUPTED }) : previous
      )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}
