
import { getQueryClient } from "./get-query-client"
import { conversationQuery, conversationsQuery, projectsQuery } from "./queries"
import { dehydrate, noop, type DehydratedState } from "@tanstack/react-query"

export async function prefetchWorkspace(): Promise<DehydratedState> {
  const queryClient = getQueryClient()

  const projects = await queryClient.query(projectsQuery()).catch(noop)
  const projectId = projects?.[0]?.id ?? null

  if (projectId) {
    const conversations = await queryClient.query(conversationsQuery(projectId)).catch(noop)
    const conversationId = conversations?.[0]?.id ?? null
    if (conversationId) await queryClient.query(conversationQuery(conversationId)).catch(noop)
  }

  return dehydrate(queryClient)
}
