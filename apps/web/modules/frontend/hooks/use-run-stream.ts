"use client"

import { useCallback, useSyncExternalStore } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  getRunStreamStatus,
  reconnectRunStream,
  subscribeRunStream,
  type StreamStatus,
} from "./run-stream"

const noop = () => {}
const serverSnapshot = (): StreamStatus => "idle"

export function useRunStream({ conversationId, runId, enabled, }: { conversationId: string | null; runId: string | null; enabled: boolean }) {
  const queryClient = useQueryClient()

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!enabled || !runId || !conversationId) return noop
      return subscribeRunStream({ runId, conversationId, queryClient }, listener)
    },
    [enabled, runId, conversationId, queryClient]
  )

  const getSnapshot = useCallback(
    (): StreamStatus => (runId ? getRunStreamStatus(runId) : "idle"),
    [runId]
  )

  const status = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot)

  const reconnect = useCallback(() => {
    if (!runId || !conversationId) return
    reconnectRunStream({ runId, conversationId, queryClient })
  }, [runId, conversationId, queryClient])

  return { status, reconnect }
}
