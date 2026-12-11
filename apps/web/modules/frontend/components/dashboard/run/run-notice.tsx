import { AgentRunStatus, type RunItem } from "@workspace/shared"
import { cn } from "@workspace/ui/lib/utils"

export function RunNotice({ run }: { run: RunItem | null }) {
  if (!run?.summary && !run?.failReason) return null

  const failed = run.status === AgentRunStatus.FAILED

  return (
    <div className="grid gap-2">
      {run.summary ? (
        <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
          {run.summary}
        </p>
      ) : null}
      {run.failReason ? (
        <p
          role={failed ? "alert" : undefined}
          className={cn(
            "whitespace-pre-wrap break-words text-sm",
            failed ? "text-destructive" : "text-muted-foreground"
          )}
        >
          {run.failReason}
        </p>
      ) : null}
    </div>
  )
}
