import { PanelHeader } from "@/components/dashboard/layout/panel"
import { RunStatusMenu } from "./run-status-menu"
import { SettingsButton } from "./settings-button"

export function RunHeader({ conversationId }: { conversationId: string | null }) {
  return (
    <PanelHeader>
      <RunStatusMenu conversationId={conversationId} />
      <SettingsButton />
    </PanelHeader>
  )
}
