import type { LLMMessage, LLMProvider, ToolDefinition } from "@workspace/shared"
import { CONTEXT_MANAGEMENT_PROMPT, INTERRUPTED_RESULT, TIERS, TOOL_OUTPUT_HEAD, TOOL_OUTPUT_MAX_CHARS, TOOL_OUTPUT_TAIL } from "./constants"
import { compactMessages, headTail } from "./context-compaction"
import { dropToFit, squeeze } from "./context-pruning"
import { messageTokens } from "./token-count"
import type { ContextOptions, ContextStage, PreparedContext } from "./types/index"

export function capToolOutput(output: string): string {
  if (output.length <= TOOL_OUTPUT_MAX_CHARS) return output;
  return headTail(
    output,
    TOOL_OUTPUT_HEAD,
    TOOL_OUTPUT_TAIL,
    "Narrow the command (grep, head, tail, a line range) to see more"
  );
}




export function truncateToolOutput(output: string): string {
  return capToolOutput(output);
}


export function repairToolHistory(messages: LLMMessage[]): LLMMessage[] {
  const repaired: LLMMessage[] = [];
  const consumed = new Set<number>();

  for (let index = 0; index < messages.length; index += 1) {
    if (consumed.has(index)) continue;
    const message = messages[index];
    if (!message || message.role === "tool") continue;

    repaired.push(message);
    if (message.role !== "assistant" || !message.tool_calls?.length) continue;

    let windowEnd = index + 1;
    while (
      windowEnd < messages.length &&
      messages[windowEnd]?.role !== "assistant"
    ) {
      windowEnd += 1;
    }

    for (const call of message.tool_calls) {
      let found = -1;
      for (
        let candidateIndex = index + 1;
        candidateIndex < windowEnd;
        candidateIndex += 1
      ) {
        const candidate = messages[candidateIndex];
        if (
          !consumed.has(candidateIndex) &&
          candidate?.role === "tool" &&
          candidate.tool_call_id === call.id
        ) {
          found = candidateIndex;
          break;
        }
      }

      if (found >= 0) {
        consumed.add(found);
        repaired.push(messages[found] as LLMMessage);
      } else {
        repaired.push({
          role: "tool",
          tool_call_id: call.id,
          content: INTERRUPTED_RESULT,
        });
      }
    }
  }

  return repaired;
}




export async function fitToContext(
  provider: LLMProvider,
  messages: LLMMessage[],
  options: { systemPrompt?: string; tools?: ToolDefinition[] } = {},
): Promise<LLMMessage[]> {
  const prepared = await prepareContext(provider, messages, {
    systemPrompt: options.systemPrompt ?? "",
    tools: options.tools ?? [],
  });
  return prepared.messages;
}




export async function prepareContext(provider: LLMProvider, messages: LLMMessage[], options: ContextOptions ): Promise<PreparedContext> {
  const ratio = options.budgetRatio ?? 0.7;
  const factor = options.tokenSafetyFactor ?? 1.15;
  const window = provider.maxContextTokens;
  const reserve =
    options.outputReserveTokens ?? Math.min(4_096, Math.floor(window * 0.1));

  const overheadRaw = await provider.countTokens([
    {
      role: "user",
      content: options.systemPrompt + JSON.stringify(options.tools),
    },
  ]);
  const overhead = Math.ceil(overheadRaw * factor);
  const contextBudget = Math.floor(window * ratio) - overhead - reserve;
  const inputBudget = provider.maxInputTokens === undefined
    ? Number.POSITIVE_INFINITY
    : Math.max(0, provider.maxInputTokens - overhead);
  const minimumBudget = Math.min(
    Math.floor(window * 0.2),
    inputBudget,
  );
  const budget = Math.min(
    Math.max(contextBudget, minimumBudget),
    inputBudget,
  );

  const count = async (list: LLMMessage[]) => {
    let sum = 0;
    for (const message of list) sum += await messageTokens(provider, message);
    return Math.ceil(sum * factor);
  };
  const done = (
    list: LLMMessage[],
    tokens: number,
    stage: ContextStage,
    droppedMessages = 0
  ): PreparedContext => ({
    messages: list,
    tokens,
    budget,
    overhead,
    stage,
    droppedMessages,
  });

  let tokens = await count(messages);
  if (tokens <= budget) return done(messages, tokens, "none");

  let working = messages;
  for (const tier of TIERS) {
    working = compactMessages(messages, tier);
    tokens = await count(working);
    if (tokens <= budget) return done(working, tokens, "compact");
  }

  const dropped = await dropToFit(provider, working, budget / factor);
  working = dropped.messages;
  tokens = await count(working);
  if (tokens <= budget) {
    return done(working, tokens, "drop", dropped.droppedMessages);
  }

  working = await squeeze(working, budget, count);
  tokens = await count(working);
  return done(working, tokens, "squeeze", dropped.droppedMessages);
}
