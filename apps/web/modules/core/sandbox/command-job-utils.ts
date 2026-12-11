import type { CommandJobSnapshot } from "./types/index";

interface EncodedCommandJobSnapshot extends Omit<CommandJobSnapshot, "output"> {
  outputBase64: string;
}

export function isCommandJobSnapshot(value: unknown): value is EncodedCommandJobSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const snapshot = value as Record<string, unknown>;
  return typeof snapshot.jobId === "string" &&
    (snapshot.status === "running" ||
      snapshot.status === "completed" ||
      snapshot.status === "failed" ||
      snapshot.status === "cancelled" ||
      snapshot.status === "timed_out") &&
    typeof snapshot.outputBase64 === "string" &&
    Number.isSafeInteger(snapshot.nextOffset) &&
    (snapshot.exitCode === null || Number.isSafeInteger(snapshot.exitCode)) &&
    typeof snapshot.outputTruncated === "boolean";
}




export function isValidJobId(jobId: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId);
}


export function waitForInterval(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, milliseconds));
  if (signal.aborted) return Promise.resolve();

  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timeout = setTimeout(finish, milliseconds);
    signal.addEventListener("abort", finish, { once: true });
  });
}
