import type { JsonObject, RunPermissionBoundary, RunRequest, ToolDefinition } from "@crewbeelab/beeloop-sdk";

export type PiNoToolsMode = "builtin" | "all";

export const piBuiltInToolNames = ["read", "bash", "edit", "write", "grep", "find", "ls"] as const;

export interface PiAdapterSecurityConfig {
  readonly toolEnabledNoTools: "builtin";
  readonly noToolNoTools: "all";
  readonly disableBuiltinTools: true;
  readonly disableExtensionDiscovery: true;
  readonly disableSkillDiscovery: true;
  readonly disablePromptDiscovery: true;
  readonly signedPackageResourceLoader: true;
  readonly inMemorySessionManager: true;
  readonly inMemorySettingsManager: true;
  readonly modelGatewayOnly: true;
  readonly toolProxyOnly: true;
}

export const piAdapterSecurityConfig: PiAdapterSecurityConfig = {
  toolEnabledNoTools: "builtin",
  noToolNoTools: "all",
  disableBuiltinTools: true,
  disableExtensionDiscovery: true,
  disableSkillDiscovery: true,
  disablePromptDiscovery: true,
  signedPackageResourceLoader: true,
  inMemorySessionManager: true,
  inMemorySettingsManager: true,
  modelGatewayOnly: true,
  toolProxyOnly: true
};

export const piAdapterResponsibilities = [
  "map BeeLoop RunRequest to PI session",
  "use noTools: builtin for BeeLoop custom-tool runs",
  "use noTools: all for no-tool runs",
  "disable PI built-in tools and extension discovery",
  "disable untrusted extension discovery",
  "load signed read-only package resources",
  "inject BeeLoop Tool Proxy only",
  "route model access through Model Gateway",
  "intercept tool calls before execution",
  "translate PI events to BeeLoop events"
] as const;

export interface PiSessionPlanInput {
  readonly runId: string;
  readonly runRequest: RunRequest;
  readonly runPermissionBoundary: RunPermissionBoundary;
  readonly packageBundle: JsonObject;
  readonly allowedTools?: readonly ToolDefinition[];
}

export interface PiSessionPlan {
  readonly runtimeAdapter: "pi";
  readonly runId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly noTools: PiNoToolsMode;
  readonly activeToolNames: readonly string[];
  readonly disabledBuiltInToolNames: typeof piBuiltInToolNames;
  readonly toolBridge: "beeloop_tool_proxy";
  readonly modelBoundary: "beeloop_model_gateway";
  readonly resourceLoader: "locked_beeloop_resource_loader";
  readonly sessionManager: "in_memory";
  readonly settingsManager: "in_memory";
  readonly eventBridge: "beeloop_event_bridge";
  readonly implementationStatus: "contract_skeleton";
}

export function selectPiNoToolsMode(activeToolNames: readonly string[]): PiNoToolsMode {
  return activeToolNames.length > 0 ? piAdapterSecurityConfig.toolEnabledNoTools : piAdapterSecurityConfig.noToolNoTools;
}

export function createPiSessionPlan({ runId, runRequest, runPermissionBoundary, allowedTools = [] }: PiSessionPlanInput): PiSessionPlan {
  const activeToolNames = allowedTools.length > 0 ? allowedTools.map((tool) => tool.name) : runPermissionBoundary.allowedTools;

  return {
    runtimeAdapter: "pi",
    runId,
    sessionId: runRequest.sessionId,
    packageId: runRequest.packageRef.id,
    noTools: selectPiNoToolsMode(activeToolNames),
    activeToolNames,
    disabledBuiltInToolNames: piBuiltInToolNames,
    toolBridge: "beeloop_tool_proxy",
    modelBoundary: "beeloop_model_gateway",
    resourceLoader: "locked_beeloop_resource_loader",
    sessionManager: "in_memory",
    settingsManager: "in_memory",
    eventBridge: "beeloop_event_bridge",
    implementationStatus: "contract_skeleton"
  };
}
