export type * from "../agent-package.js";
export type * from "../capability-token.js";
export type * from "../json.js";
export type * from "../memory.js";
export type * from "../permission.js";
export type * from "../proposal.js";
export type * from "../product-boundary.js";
export type * from "../release.js";
export type * from "../run.js";
export type * from "../runtime.js";
export type * from "../tool.js";
export type * from "../trace.js";

export interface BeeLoopSdkContractGroup {
  readonly package: "AgentPackageManifest";
  readonly run: "RunRequest";
  readonly runtime: "RuntimeRunInput";
  readonly tool: "ToolDefinition";
  readonly permission: "PermissionDecisionInput";
  readonly capability: "CapabilityToken";
  readonly productBoundary: "ProductBoundaryManifest";
  readonly memory: "MemoryRecord";
  readonly trace: "RunTraceEvent";
  readonly proposal: "ChangeProposal";
  readonly release: "ReleaseRequest";
}

export const beeLoopSdkContractGroup: BeeLoopSdkContractGroup = {
  package: "AgentPackageManifest",
  run: "RunRequest",
  runtime: "RuntimeRunInput",
  tool: "ToolDefinition",
  permission: "PermissionDecisionInput",
  capability: "CapabilityToken",
  productBoundary: "ProductBoundaryManifest",
  memory: "MemoryRecord",
  trace: "RunTraceEvent",
  proposal: "ChangeProposal",
  release: "ReleaseRequest"
};
