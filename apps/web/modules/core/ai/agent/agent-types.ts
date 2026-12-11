import type {
  AgentRunLogEvent,
  AgentRunLogType,
  AgentRunStatus,
  LLMMessage,
  Result,
} from "@workspace/shared";

export type { AgentRunLogEvent, AgentRunLogType } from "@workspace/shared";

export interface AgentRunContext {
  runId: string;
  conversationId: string;
  projectId: string;
  branchName?: string;
  projectContext?: string;
  resume?: boolean;
}

export interface StoredConversationMessage {
  conversationId: string;
  runId?: string | null;
  role: LLMMessage["role"];
  content: string;
  toolCallsJson?: string | null;
  toolCallId?: string | null;
}

export interface AgentRunPersistence {
  loadConversationMessages(
    conversationId: string,
  ): Promise<Result<StoredConversationMessage[]>>;
  appendConversationMessage(
    message: StoredConversationMessage,
  ): Promise<Result<void>>;
  updateRunStatus(
    runId: string,
    status: AgentRunStatus,
    failReason?: string,
  ): Promise<Result<{ applied: boolean }>>;
  updateRunSummary(runId: string, summary: string): Promise<Result<void>>;
  appendRunLog(
    input: Omit<AgentRunLogEvent, "id" | "createdAt">,
  ): Promise<Result<AgentRunLogEvent>>;
  listRunLogsAfter(
    runId: string,
    afterId: number,
    limit: number,
  ): Promise<Result<AgentRunLogEvent[]>>;
}

export interface AgentChannel {
  sendMessage(text: string): Promise<void>;
  sendLog(event: AgentRunLogEvent): Promise<void>;
  waitForReply(timeoutMs: number, signal?: AbortSignal): Promise<Result<string>>;
}

export interface AgentExecutor {
  run(context: AgentRunContext): Promise<void>;
  stop(): void;
}
