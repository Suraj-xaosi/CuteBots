"use client"

import { useQuery } from "@tanstack/react-query"
import type { ActivityItem } from "@workspace/shared"
import { runActivityQuery } from "./queries"

const EMPTY: ActivityItem[] = []

export function useRunActivity(runId: string | null) {
  const { data } = useQuery(runActivityQuery(runId))
  return data ?? EMPTY
}
