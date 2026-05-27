import type { WaggleRepositories } from "../storage/repositories.js";
import { AgentRunRepositoryService } from "./agent-run-repository-service.js";
import { AgentSessionRepositoryService } from "./agent-session-repository-service.js";
import { RunPermissionBoundaryRepositoryService } from "./run-permission-boundary-repository-service.js";

export interface SessionRunRepositoryServices {
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
  readonly runPermissionBoundaries: RunPermissionBoundaryRepositoryService;
}

export function createSessionRunRepositoryServices(repositories: Pick<WaggleRepositories, "agentSessions" | "agentRuns" | "agentPackages" | "runPermissionBoundaries">): SessionRunRepositoryServices {
  return {
    sessions: new AgentSessionRepositoryService(repositories),
    runs: new AgentRunRepositoryService(repositories),
    runPermissionBoundaries: new RunPermissionBoundaryRepositoryService(repositories)
  };
}
