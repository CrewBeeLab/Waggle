import type { RunPermissionBoundary } from "@crewbeelab/beeloop-sdk";
import type { WaggleRepositories } from "../storage/repositories.js";

export class RunPermissionBoundaryRepositoryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "runPermissionBoundaries">) {}

  async get(boundaryId: string): Promise<RunPermissionBoundary | undefined> {
    return this.repositories.runPermissionBoundaries.get(boundaryId);
  }

  async getForRun(runId: string): Promise<RunPermissionBoundary | undefined> {
    const boundaries = await this.repositories.runPermissionBoundaries.list();
    return boundaries.find((boundary) => boundary.runId === runId);
  }
}
