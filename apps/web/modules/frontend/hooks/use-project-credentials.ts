"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { saveProjectCredentials } from "@workspace/backend/credentials/actions"
import { projectCredentialsQuery } from "./queries"
import { unwrapVoid } from "./unwrap"

export type ProjectCredentialsInput = Parameters<typeof saveProjectCredentials>[1]

export function useProjectCredentials(projectId: string, open: boolean) {
  return useQuery({ ...projectCredentialsQuery(projectId), enabled: open })
}


export function useSaveProjectCredentials(projectId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: ProjectCredentialsInput) =>
      unwrapVoid(saveProjectCredentials(projectId, input)),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: projectCredentialsQuery(projectId).queryKey }),
  })
}
