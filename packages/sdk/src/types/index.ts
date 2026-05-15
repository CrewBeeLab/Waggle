export type * from "../agent-package.js";
export type * from "../capability-token.js";
export type * from "../json.js";
export type * from "../memory.js";
export type * from "../permission.js";
export type * from "../proposal.js";
export type * from "../run.js";
export type * from "../tool.js";
export type * from "../trace.js";

export interface BeeLoopSdkContractGroup {
  readonly package: "AgentPackageManifest";
  readonly run: "RunRequest";
  readonly tool: "ToolDefinition";
  readonly permission: "PermissionDecisionInput";
  readonly capability: "CapabilityToken";
  readonly memory: "MemoryRecord";
  readonly trace: "RunTraceEvent";
  readonly proposal: "ChangeProposal";
}

export const beeLoopSdkContractGroup: BeeLoopSdkContractGroup = {
  package: "AgentPackageManifest",
  run: "RunRequest",
  tool: "ToolDefinition",
  permission: "PermissionDecisionInput",
  capability: "CapabilityToken",
  memory: "MemoryRecord",
  trace: "RunTraceEvent",
  proposal: "ChangeProposal"
};
