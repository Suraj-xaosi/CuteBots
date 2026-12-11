"use client"

import { useState, type ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { getQueryClient } from "@/hooks/get-query-client"
import { WorkspaceProvider } from "@/state/workspace-context"

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(getQueryClient)

  return (
    <WorkspaceProvider>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WorkspaceProvider>
  )
}
