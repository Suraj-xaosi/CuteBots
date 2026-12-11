import type { ComponentProps } from "react"
import { cn } from "@workspace/ui/lib/utils"

export function Panel({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-background",
        className
      )}
      {...props}
    />
  )
}




export function PanelHeader({ className, ...props }: ComponentProps<"header">) {
  return (
    <header
      className={cn("@container flex h-14 shrink-0 items-center justify-end gap-2 px-3", className)}
      {...props}
    />
  )
}




export function PanelBody({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]", className)}
      {...props}
    />
  )
}
