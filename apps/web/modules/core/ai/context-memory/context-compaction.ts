import type { LLMMessage, ToolCall } from "@workspace/shared"
import { MARKER_ALLOWANCE } from "./constants"
import type { Tier } from "./types/index"

export function compactMessages(messages: LLMMessage[], tier: Tier): LLMMessage[] {
  const calls = indexCalls(messages);

  const toolPositions: number[] = [];
  let lastAssistant = -1;
  messages.forEach((message, index) => {
    if (message.role === "tool") toolPositions.push(index);
    if (message.role === "assistant") lastAssistant = index;
  });
  const protectedResults = new Set(toolPositions.slice(-tier.keepRecentResults));

  return messages.map((message, index) => {
    if (message.role === "tool") {
      if (
        protectedResults.has(index) ||
        message.content.length <= tier.resultChars + MARKER_ALLOWANCE
      ) {
        return message;
      }
      const head = Math.floor(tier.resultChars * 0.6);
      const tail = tier.resultChars - head;
      return {
        ...message,
        content: headTail(
          message.content,
          head,
          tail,
          `Old output of ${describeCall(calls.get(message.tool_call_id))}; re-run the tool if you need it`
        ),
      };
    }

    if (message.role === "assistant" && index < lastAssistant) {
      const original = message.tool_calls ?? [];
      if (!original.length) return message;
      let changed = false;
      const shrunk = original.map((call) => {
        const args = shrinkArgs(call.arguments, tier.argChars);
        if (args === call.arguments) return call;
        changed = true;
        return { ...call, arguments: args };
      });
      return changed ? { ...message, tool_calls: shrunk } : message;
    }

    return message;
  });
}




export function shrinkArgs(args: Record<string, unknown>, max: number ): Record<string, unknown> {
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === "string" && value.length > max + MARKER_ALLOWANCE) {
      out[key] =
        `${value.slice(0, max)}\n[... +${value.length - max} chars omitted from history; the file on disk is complete ...]`;
      changed = true;
    } else {
      out[key] = value;
    }
  }
  return changed ? out : args;
}




export function headTail(text: string, head: number, tail: number, hint: string): string {
  const omitted = text.length - head - tail;
  return `${text.slice(0, head)}\n\n[... ${omitted} chars omitted. ${hint} ...]\n\n${text.slice(-tail)}`;
}




export function indexCalls(messages: LLMMessage[]): Map<string, ToolCall> {
  const calls = new Map<string, ToolCall>();
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const call of message.tool_calls ?? []) calls.set(call.id, call);
  }
  return calls;
}




export function stringArg(call: ToolCall, key: string): string | undefined {
  const value = call.arguments[key];
  return typeof value === "string" ? value : undefined;
}




export function describeCall(call: ToolCall | undefined): string {
  if (!call) return "a tool call";
  const key = ["path", "command", "query", "directory", "glob"]
    .map((name) => stringArg(call, name))
    .find((value) => value !== undefined);
  return key ? `${call.name} ${clip(key, 100)}` : call.name;
}




export function clip(text: string, max: number): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
}




export function list(items: string[], max: number): string {
  const shown = items.slice(0, max).join(", ");
  return items.length > max ? `${shown} (+${items.length - max} more)` : shown;
}
