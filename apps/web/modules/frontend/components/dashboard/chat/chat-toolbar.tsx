import { PanelHeader } from "@/components/dashboard/layout/panel"
import { AddProjectButton } from "./add-project-button"
import { FilesButton } from "./files-button"
import { ProjectSelect } from "./project-select"

export function ChatToolbar() {
  return (
    <PanelHeader>
      <AddProjectButton />
      <FilesButton />
      <ProjectSelect />
    </PanelHeader>
  )
}
