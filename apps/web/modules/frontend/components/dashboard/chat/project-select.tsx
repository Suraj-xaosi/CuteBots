"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { useProjects } from "@/hooks/use-projects"
import { useSelectedProject } from "@/hooks/use-selection"
import { useWorkspaceContext } from "@/state/workspace-context"
import { workspaceActions } from "@/state/workspace-reducer"

export function ProjectSelect() {
  const { dispatch } = useWorkspaceContext()
  const { data: projects } = useProjects()
  const active = useSelectedProject()

  if (!projects?.length) return null

  return (
    <Select
      value={active?.id ?? ""}
      onValueChange={(id) => {
        if (id) dispatch(workspaceActions.projectSelected(id))
      }}
    >
      <SelectTrigger aria-label="Project" className="w-40 min-w-0 shrink">
        <SelectValue placeholder="Choose a project" />
      </SelectTrigger>
      <SelectContent>
        {projects.map((project) => (
          <SelectItem key={project.id} value={project.id}>
            {project.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
