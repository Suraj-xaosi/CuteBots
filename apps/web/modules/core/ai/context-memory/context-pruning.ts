import type { LLMMessage, LLMProvider } from "@workspace/shared"
import {
  DIGEST_MAX_CHARS,
  DIGEST_TOKEN_RESERVE,
  MIN_TOOL_RESULT_CHARS,
  MIN_WORK_BLOCKS_KEPT,
} from "./constants"
import { blockTokens, messageTokens } from "./token-count"
import { clip, headTail, indexCalls, list, stringArg } from "./context-compaction"

export async function dropToFit(provider: LLMProvider, messages: LLMMessage[], rawBudget: number ): Promise<{ messages: LLMMessage[]; droppedMessages: number }> {
  const blocks = toBlocks(messages);

  let anchor = -1;
  blocks.forEach((block, index) => {
    if (block[0]?.role === "user") anchor = index;
  });
  if (anchor < 0) return { messages, droppedMessages: 0 };

  const sizes: number[] = [];
  for (const block of blocks) sizes.push(await blockTokens(provider, block));
  let total = sizes.reduce((sum, size) => sum + size, 0);
  const limit = rawBudget - DIGEST_TOKEN_RESERVE;
  const dropped = new Set<number>();

  let index = 0;
  while (
    index < anchor &&
    (total > limit || blocks[index]?.[0]?.role !== "user")
  ) {
    dropped.add(index);
    total -= sizes[index] ?? 0;
    index += 1;
  }

  const keepFrom = blocks.length - MIN_WORK_BLOCKS_KEPT;
  for (let j = anchor + 1; j < keepFrom && total > limit; j += 1) {
    dropped.add(j);
    total -= sizes[j] ?? 0;
  }

  if (dropped.size === 0) return { messages, droppedMessages: 0 };

  const droppedMessages = blocks.flatMap((block, i) =>
    dropped.has(i) ? block : []
  );
  const digest = buildDigest(droppedMessages);

  const kept: LLMMessage[] = [];
  blocks.forEach((block, i) => {
    if (dropped.has(i)) return;
    if (i === anchor && block[0]?.role === "user") {
      kept.push({ ...block[0], content: `${block[0].content}\n\n${digest}` });
      kept.push(...block.slice(1));
    } else {
      kept.push(...block);
    }
  });

  return { messages: kept, droppedMessages: droppedMessages.length };
}




export function toBlocks(messages: LLMMessage[]): LLMMessage[][] {
  const blocks: LLMMessage[][] = [];
  for (const message of messages) {
    const last = blocks[blocks.length - 1];
    if (message.role === "tool" && last) last.push(message);
    else blocks.push([message]);
  }
  return blocks;
}




export function buildDigest(dropped: LLMMessage[]): string {
  const calls = indexCalls(dropped);
  const edited = new Set<string>();
  const read = new Set<string>();
  const commands = new Map<string, { text: string; exit?: string }>();
  const other = new Map<string, number>();
  const requests: string[] = [];
  const answers: string[] = [];
  const notes: string[] = [];

  for (const message of dropped) {
    if (message.role === "user") {
      requests.push(clip(message.content, 160));
      continue;
    }

    if (message.role === "assistant") {
      if (message.content.trim()) notes.push(clip(message.content, 250));
      for (const call of message.tool_calls ?? []) {
        const path = stringArg(call, "path");
        if (call.name === "write_file" || call.name === "str_replace") {
          if (path) edited.add(path);
        } else if (call.name === "read_file") {
          if (path) read.add(path);
        } else if (call.name === "run_command") {
          commands.set(call.id, {
            text: clip(stringArg(call, "command") ?? "", 80),
          });
        } else if (call.name !== "ask_human") {
          other.set(call.name, (other.get(call.name) ?? 0) + 1);
        }
      }
      continue;
    }

    const call = calls.get(message.tool_call_id);
    if (call?.name === "run_command") {
      const code = /Command exited with code (-?\d+)/.exec(message.content)?.[1];
      const entry = commands.get(call.id);
      if (entry && code !== undefined) entry.exit = code;
    } else if (call?.name === "ask_human") {
      answers.push(
        `${clip(stringArg(call, "question") ?? "", 100)} -> ${clip(message.content, 200)}`
      );
    }
  }

  const lines: string[] = [];
  if (requests.length) {
    lines.push(
      `Earlier user requests: ${requests.slice(-4).map((r) => `"${r}"`).join("; ")}`
    );
  }
  if (answers.length) {
    lines.push(`Answers the user already gave: ${answers.slice(-4).join(" | ")}`);
  }
  if (edited.size) lines.push(`Files you edited/wrote: ${list([...edited], 25)}`);
  if (read.size) lines.push(`Files you read: ${list([...read], 15)}`);
  if (commands.size) {
    lines.push(
      `Commands you ran: ${[...commands.values()]
        .slice(-12)
        .map((c) => `${c.text}${c.exit !== undefined ? ` (exit ${c.exit})` : ""}`)
        .join("; ")}`
    );
  }
  if (other.size) {
    lines.push(
      `Other tools used: ${[...other].map(([name, n]) => `${name}x${n}`).join(", ")}`
    );
  }
  if (notes.length) {
    lines.push(`Your latest progress notes before the cut: ${notes.slice(-2).join(" / ")}`);
  }

  const text = [
    `[Context note: ${dropped.length} earlier messages were removed from this prompt to fit the context window.`,
    ...lines,
    "Removed output is not visible any more: re-read files before editing them.]",
  ].join("\n");

  return text.length > DIGEST_MAX_CHARS
    ? `${text.slice(0, DIGEST_MAX_CHARS - 1)}…]`
    : text;
}




export async function squeeze(messages: LLMMessage[], budget: number, count: (list: LLMMessage[]) => Promise<number> ): Promise<LLMMessage[]> {
  let working = messages;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if ((await count(working)) <= budget) break;

    let target = -1;
    let size = MIN_TOOL_RESULT_CHARS;
    working.forEach((message, index) => {
      if (message.role === "tool" && message.content.length > size) {
        target = index;
        size = message.content.length;
      }
    });
    if (target < 0) break;

    const next = Math.max(MIN_TOOL_RESULT_CHARS, Math.floor(size / 2));
    working = working.map((message, index) =>
      index === target && message.role === "tool"
        ? {
            ...message,
            content: headTail(
              message.content,
              Math.floor(next * 0.6),
              Math.floor(next * 0.4),
              "Cut to fit the context window"
            ),
          }
        : message
    );
  }

  return working;
}
