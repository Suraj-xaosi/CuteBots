"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { CreateProjectInput } from "@workspace/shared"
import { createProject, deleteProject } from "@workspace/backend/projects/actions"
import { projectsQuery } from "./queries"
import { unwrap } from "./unwrap"
import { useWorkspaceContext } from "@/state/workspace-context"
import { workspaceActions } from "@/state/workspace-reducer"

export function useProjects() {
  return useQuery(projectsQuery())
}


export function useDeleteProject() {
  const queryClient = useQueryClient()
  const { dispatch } = useWorkspaceContext()

  return useMutation({
    mutationFn: (projectId: string) => unwrap(deleteProject(projectId, { force: true })),
    onSuccess: async (_, projectId) => {
      await queryClient.invalidateQueries({ queryKey: projectsQuery().queryKey })
      dispatch(workspaceActions.projectCleared())
      queryClient.removeQueries({ queryKey: ["conversations", projectId] })
    },
  })
}




export function useCreateProject() {
  const queryClient = useQueryClient()
  const { dispatch } = useWorkspaceContext()

  return useMutation({
    mutationFn: (input: CreateProjectInput) => unwrap(createProject(input)),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: projectsQuery().queryKey })
      dispatch(workspaceActions.projectSelected(created.id))
    },
  })
}
