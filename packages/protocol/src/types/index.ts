export type * from "../agent-package.js";
export type * from "../agent-package-author-source.js";
export type * from "../run-permission-boundary.js";
export type * from "../json.js";
export type * from "../memory.js";
export type * from "../permission.js";
export type * from "../proposal.js";
export type * from "../product-integration.js";
export type * from "../release.js";
export type * from "../run.js";
export type * from "../runtime.js";
export type * from "../sandbox-profile.js";
export type * from "../session.js";
export type * from "../storage.js";
export type * from "../tool.js";
export type * from "../trace.js";
export type * from "../worker.js";

export interface WaggleSdkContractGroup {
  readonly package: "AgentPackageManifest";
  readonly packageAuthorSource: "AgentPackageAuthorSourceBundle";
  readonly run: "RunRequest";
  readonly runtime: "RuntimeRunInput";
  readonly tool: "ToolDefinition";
  readonly permission: "PermissionDecisionInput";
  readonly runPermissionBoundary: "RunPermissionBoundary";
  readonly productIntegration: "ProductIntegrationManifest";
  readonly providerBundle: "ProviderBundle";
  readonly session: "AgentSessionRecord";
  readonly sandboxProfile: "SandboxProfile";
  readonly workerPool: "RunnerWorkerPoolManifest";
  readonly memory: "MemoryRecord";
  readonly event: "RunEvent";
  readonly trace: "RunTraceEvent";
  readonly proposal: "ChangeProposal";
  readonly release: "ReleaseRequest";
  readonly storage: "StorageProfileInfo";
}

export const waggleSdkContractGroup: WaggleSdkContractGroup = {
  package: "AgentPackageManifest",
  packageAuthorSource: "AgentPackageAuthorSourceBundle",
  run: "RunRequest",
  runtime: "RuntimeRunInput",
  tool: "ToolDefinition",
  permission: "PermissionDecisionInput",
  runPermissionBoundary: "RunPermissionBoundary",
  productIntegration: "ProductIntegrationManifest",
  providerBundle: "ProviderBundle",
  session: "AgentSessionRecord",
  sandboxProfile: "SandboxProfile",
  workerPool: "RunnerWorkerPoolManifest",
  memory: "MemoryRecord",
  event: "RunEvent",
  trace: "RunTraceEvent",
  proposal: "ChangeProposal",
  release: "ReleaseRequest",
  storage: "StorageProfileInfo"
};
