import type { WaggleRepositories } from "../storage/repositories.js";
import { AgentRunRepositoryService } from "./agent-run-repository-service.js";
import { AgentSessionRepositoryService } from "./agent-session-repository-service.js";
import { RunEvidenceRepositoryService } from "./run-evidence-repository-service.js";
import { RunPermissionBoundaryRepositoryService } from "./run-permission-boundary-repository-service.js";

export interface SessionRunRepositoryServices {
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
  readonly runEvidence: RunEvidenceRepositoryService;
  readonly runPermissionBoundaries: RunPermissionBoundaryRepositoryService;
}

export function createSessionRunRepositoryServices(repositories: Pick<WaggleRepositories, "projects" | "projectCapabilityBindings" | "providerAvailability" | "providerInstallations" | "productIntegrations" | "sessionProviderProfiles" | "runProviderSurfaces" | "runModelSurfaces" | "modelConnections" | "modelCredentials" | "agentSessions" | "agentRuns" | "agentPackages" | "runPermissionBoundaries" | "traceEvents" | "auditRecords" | "toolCalls" | "permissionDecisions" | "toolDefinitions" | "idempotencyKeys" | "runQueue" | "workspaceDiffSnapshots" | "workspaceFileOperations" | "outboxEvents" | "callbackDeliveries">): SessionRunRepositoryServices {
  return {
    sessions: new AgentSessionRepositoryService(repositories),
    runs: new AgentRunRepositoryService(repositories),
    runEvidence: new RunEvidenceRepositoryService(repositories),
    runPermissionBoundaries: new RunPermissionBoundaryRepositoryService(repositories)
  };
}
