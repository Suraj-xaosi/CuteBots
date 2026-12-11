import { HydrationBoundary } from "@tanstack/react-query"
import { Workspace, prefetchWorkspace } from "@workspace/frontend"
import { connection } from "next/server"

export default async function WorkspacePage() {
   await connection()
  return (
    <HydrationBoundary state={await prefetchWorkspace()}>
      <Workspace />
    </HydrationBoundary>
  )
}
