"use client"

import { useConversations } from "./use-conversations"
import { useProjects } from "./use-projects"
import { useWorkspaceContext } from "@/state/workspace-context"

export function useSelectedProjectId(): string | null {
  const { state } = useWorkspaceContext()
  const stored = state.selectedProjectId
  const { data: projects } = useProjects()

  if (!projects) return stored
  return projects.some((project) => project.id === stored) ? stored : (projects[0]?.id ?? null)
}




export function useSelectedProject() {
  const projectId = useSelectedProjectId()
  const { data: projects } = useProjects()
  return projects?.find((project) => project.id === projectId) ?? null
}




export function useActiveConversationId(): string | null {
  const projectId = useSelectedProjectId()
  const { state } = useWorkspaceContext()
  const stored = state.activeConversationId
  const { data: conversations } = useConversations(projectId)

  if (!conversations) return stored
  return conversations.some((item) => item.id === stored) ? stored : (conversations[0]?.id ?? null)
}
