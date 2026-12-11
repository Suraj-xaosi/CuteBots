import type { LLMMessage, LLMProvider } from "@workspace/shared"
import { PER_MESSAGE_OVERHEAD } from "./constants"

const tokenCache = new WeakMap<object, number>();

export async function messageTokens(provider: LLMProvider, message: LLMMessage ): Promise<number> {
  const hit = tokenCache.get(message);
  if (hit !== undefined) return hit;
  const tokens =
    (await provider.countTokens([message])) + PER_MESSAGE_OVERHEAD;
  tokenCache.set(message, tokens);
  return tokens;
}




export async function blockTokens(provider: LLMProvider, block: LLMMessage[] ): Promise<number> {
  let sum = 0;
  for (const message of block) sum += await messageTokens(provider, message);
  return sum;
}
