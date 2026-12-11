import { queryOptions, skipToken } from "@tanstack/react-query"
import { listConversations, getConversation } from "@workspace/backend/conversations/actions"
import { listProjects } from "@workspace/backend/projects/actions"
import { getProjectCredentials } from "@workspace/backend/credentials/actions"
import { getRunActivity } from "@workspace/backend/runs/activity-actions"
import {
  getSandboxStatus,
  listProjectFiles,
  readProjectFile,
} from "@workspace/backend/sandbox/actions"
import { queryKeys } from "./query-keys"
import { unwrap } from "./unwrap"

export const projectsQuery = () =>
  queryOptions({
    queryKey: queryKeys.projects(),
    queryFn: () => unwrap(listProjects()),
  })

export const conversationsQuery = (projectId: string | null) =>
  queryOptions({
    queryKey: queryKeys.conversations(projectId),
    queryFn:
      projectId === null
        ? skipToken
        : () => unwrap(listConversations(projectId)),
  })

export const conversationQuery = (conversationId: string | null) =>
  queryOptions({
    queryKey: queryKeys.conversation(conversationId),
    queryFn:
      conversationId === null
        ? skipToken
        : () => unwrap(getConversation(conversationId)),
  })

export const runActivityQuery = (runId: string | null) =>
  queryOptions({
    queryKey: queryKeys.runActivity(runId),
    queryFn: runId === null ? skipToken : () => unwrap(getRunActivity(runId)),
    staleTime: Infinity,
  })

export const projectDirectoryQuery = (projectId: string, path: string) =>
  queryOptions({
    queryKey: queryKeys.projectDirectory(projectId, path),
    queryFn: () => unwrap(listProjectFiles(projectId, path)),
    staleTime: 0,
  })

export const projectFileQuery = (projectId: string, path: string | null) =>
  queryOptions({
    queryKey: queryKeys.projectFile(projectId, path),
    queryFn:
      path === null
        ? skipToken
        : () => unwrap(readProjectFile(projectId, path)),
    staleTime: 0,
  })

export const projectCredentialsQuery = (projectId: string) =>
  queryOptions({
    queryKey: queryKeys.projectCredentials(projectId),
    queryFn: () => unwrap(getProjectCredentials(projectId)),
    staleTime: 0,
  })

export const sandboxStatusQuery = (projectId: string) =>
  queryOptions({
    queryKey: queryKeys.sandboxStatus(projectId),
    queryFn: () => unwrap(getSandboxStatus(projectId)),
    staleTime: 0,
  })
