export type * from "../agent-package.js";
export type * from "../agent-package-author-source.js";
export type * from "../capability-token.js";
export type * from "../json.js";
export type * from "../memory.js";
export type * from "../permission.js";
export type * from "../proposal.js";
export type * from "../product-boundary.js";
export type * from "../product-integration.js";
export type * from "../release.js";
export type * from "../run.js";
export type * from "../run-permission.js";
export type * from "../runtime.js";
export type * from "../sandbox-profile.js";
export type * from "../session.js";
export type * from "../storage.js";
export type * from "../tool.js";
export type * from "../trace.js";
export type * from "../worker.js";

export interface BeeLoopSdkContractGroup {
  readonly package: "AgentPackageManifest";
  readonly packageAuthorSource: "AgentPackageAuthorSourceBundle";
  readonly run: "RunRequest";
  readonly runtime: "RuntimeRunInput";
  readonly tool: "ToolDefinition";
  readonly permission: "PermissionDecisionInput";
  readonly capability: "CapabilityToken";
  readonly productBoundary: "ProductBoundaryManifest";
  readonly productIntegration: "ProductIntegrationManifest";
  readonly session: "AgentSessionRecord";
  readonly runPermissionBoundary: "RunPermissionSnapshot";
  readonly sandboxProfile: "SandboxProfile";
  readonly workerPool: "RunnerWorkerPoolManifest";
  readonly memory: "MemoryRecord";
  readonly trace: "RunTraceEvent";
  readonly proposal: "ChangeProposal";
  readonly release: "ReleaseRequest";
  readonly storage: "StorageProfileInfo";
}

export const beeLoopSdkContractGroup: BeeLoopSdkContractGroup = {
  package: "AgentPackageManifest",
  packageAuthorSource: "AgentPackageAuthorSourceBundle",
  run: "RunRequest",
  runtime: "RuntimeRunInput",
  tool: "ToolDefinition",
  permission: "PermissionDecisionInput",
  capability: "CapabilityToken",
  productBoundary: "ProductBoundaryManifest",
  productIntegration: "ProductIntegrationManifest",
  session: "AgentSessionRecord",
  runPermissionBoundary: "RunPermissionSnapshot",
  sandboxProfile: "SandboxProfile",
  workerPool: "RunnerWorkerPoolManifest",
  memory: "MemoryRecord",
  trace: "RunTraceEvent",
  proposal: "ChangeProposal",
  release: "ReleaseRequest",
  storage: "StorageProfileInfo"
};
