import type { LLMMessage, ToolDefinition } from "@workspace/shared"

export interface Tier {
  keepRecentResults: number;
  resultChars: number;
  argChars: number;
}

export type ContextStage = "none" | "compact" | "drop" | "squeeze";

export interface ContextOptions {
  systemPrompt: string;
  tools: ToolDefinition[];
  budgetRatio?: number;
  outputReserveTokens?: number;
  tokenSafetyFactor?: number;
}

export interface PreparedContext {
  messages: LLMMessage[];
  tokens: number;
  budget: number;
  overhead: number;
  stage: ContextStage;
  droppedMessages: number;
}
