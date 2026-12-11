import { prisma } from "@workspace/db";
import type { Sandbox } from "@workspace/core";
import { ErrorCode, type Result } from "@workspace/shared";
import { containers } from "../runs/agent-runtime";

export class SandboxAccessService {
  async attachSandbox(projectId: string): Promise<Result<Sandbox>> {
    const attached = containers.get(projectId);
    if (attached.ok) return attached;

    const recovered = await containers.recover(projectId);
    if (recovered.ok) return containers.get(projectId);

    return { ok: false, error: "Sandbox is not available", code: ErrorCode.CONTAINER_NOT_FOUND };
  }




  async requireRunningSandbox(projectId: string): Promise<Result<Sandbox>> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { sandbox_status: true },
    });
    if (!project) return { ok: false, error: "Project not found", code: ErrorCode.TASK_NOT_FOUND };
    if (project.sandbox_status !== "RUNNING") {
      return { ok: false, error: "Sandbox is stopped. Start it first.", code: ErrorCode.CONTAINER_NOT_FOUND };
    }
    return this.attachSandbox(projectId);
  }




}

export const sandboxAccessService = new SandboxAccessService();
