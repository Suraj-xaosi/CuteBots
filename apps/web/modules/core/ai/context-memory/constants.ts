import type { Tier } from "./types/index"

export const PER_MESSAGE_OVERHEAD = 6;

export const MIN_WORK_BLOCKS_KEPT = 2;

export const MARKER_ALLOWANCE = 220;

export const MIN_TOOL_RESULT_CHARS = 800;

export const DIGEST_MAX_CHARS = 2_000;

export const DIGEST_TOKEN_RESERVE = 700;

export const TIERS: readonly Tier[] = [
  { keepRecentResults: 8, resultChars: 2_000, argChars: 2_000 },
  { keepRecentResults: 4, resultChars: 600, argChars: 500 },
  { keepRecentResults: 2, resultChars: 200, argChars: 200 },
];

export const TOOL_OUTPUT_MAX_CHARS = 8_000;

export const TOOL_OUTPUT_HEAD = 5_000;

export const TOOL_OUTPUT_TAIL = 2_500;

export const CONTEXT_MANAGEMENT_PROMPT = [
  "Your context window is limited. Older tool output and file contents may be trimmed from your view and replaced by a short note.",
  "Read in small pieces: use grep, head, tail or sed -n 'START,ENDp'. Never cat large files or dump whole directories.",
  "Do not assume earlier tool output is still visible: re-read the relevant lines before editing a file.",
  "After finishing a sub-step, say in one line what you did and what remains, so that progress survives trimming.",
].join("\n");

export const INTERRUPTED_RESULT =
  "This tool call was interrupted before it finished. Reassess whether it completed before continuing.";
