import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CircleStop,
  Clock,
  LoaderCircle,
} from "lucide-react"
import { AgentRunStatus, type AgentRunStatusValue } from "@workspace/shared"
import { cn } from "@workspace/ui/lib/utils"

export function StatusIcon({ status, className, }: { status: AgentRunStatusValue | null; className?: string }) {
  const base = cn("size-4 shrink-0", className)

  if (status === AgentRunStatus.DONE) return <CircleCheck className={base} aria-hidden />
  if (status === AgentRunStatus.RUNNING)
    return <LoaderCircle className={cn(base, "animate-spin")} aria-hidden />
  if (status === AgentRunStatus.WAITING_FOR_INPUT) return <CircleDot className={base} aria-hidden />
  if (status === AgentRunStatus.FAILED)
    return <Ban className={cn(base, "text-destructive")} aria-hidden />
  if (status === AgentRunStatus.QUEUED)
    return <Clock className={cn(base, "text-muted-foreground")} aria-hidden />
  if (status === AgentRunStatus.INTERRUPTED)
    return <CircleStop className={cn(base, "text-muted-foreground")} aria-hidden />
  if (status === AgentRunStatus.AWAITING_APPROVAL)
    return <CircleHelp className={base} aria-hidden />
  return <CircleDashed className={cn(base, "text-muted-foreground")} aria-hidden />
}




export function statusLabel(status: string | null) {
  if (!status) return "Idle"
  const text = status.replaceAll("_", " ").toLowerCase()
  return text.charAt(0).toUpperCase() + text.slice(1)
}
