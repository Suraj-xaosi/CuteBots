import { AgentRunStatus, type AgentRunStatusValue } from "@workspace/shared"

export type RunPhase =
  | "none"
  | "starting"
  | "working"
  | "waiting"
  | "done"
  | "failed"
  | "stopped"

export function phaseOf(status: AgentRunStatusValue | null | undefined): RunPhase {
  switch (status) {
    case AgentRunStatus.QUEUED:
      return "starting"
    case AgentRunStatus.RUNNING:
    case AgentRunStatus.AWAITING_APPROVAL:
      return "working"
    case AgentRunStatus.WAITING_FOR_INPUT:
      return "waiting"
    case AgentRunStatus.DONE:
      return "done"
    case AgentRunStatus.FAILED:
      return "failed"
    case AgentRunStatus.INTERRUPTED:
      return "stopped"
    default:
      return "none"
  }
}




export function blocksComposer(phase: RunPhase): boolean {
  return phase === "starting" || phase === "working"
}


export function canStop(phase: RunPhase): boolean {
  return phase === "starting" || phase === "working" || phase === "waiting"
}
