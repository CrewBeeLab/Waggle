import type { CapabilityToken, JsonObject, RunRequest } from "@crewbeelab/beeloop-sdk";

export interface PiAdapterSecurityConfig {
  readonly noTools: "all";
  readonly disableBuiltinTools: true;
  readonly disableExtensionDiscovery: true;
  readonly signedPackageResourceLoader: true;
  readonly modelGatewayOnly: true;
  readonly toolProxyOnly: true;
}

export const piAdapterSecurityConfig: PiAdapterSecurityConfig = {
  noTools: "all",
  disableBuiltinTools: true,
  disableExtensionDiscovery: true,
  signedPackageResourceLoader: true,
  modelGatewayOnly: true,
  toolProxyOnly: true
};

export const piAdapterResponsibilities = [
  "map BeeLoop RunRequest to PI session",
  "disable PI built-in tools",
  "disable untrusted extension discovery",
  "load signed read-only package resources",
  "inject BeeLoop Tool Proxy only",
  "route model access through Model Gateway",
  "intercept tool calls before execution",
  "translate PI events to BeeLoop events"
] as const;

export interface PiSessionPlanInput {
  readonly runRequest: RunRequest;
  readonly capabilityToken: CapabilityToken;
  readonly packageBundle: JsonObject;
}

export interface PiSessionPlan {
  readonly runtimeAdapter: "pi";
  readonly runId: string;
  readonly agentId: string;
  readonly mode: string;
  readonly noTools: "all";
  readonly toolBridge: "beeloop_tool_proxy";
  readonly modelBoundary: "beeloop_model_gateway";
  readonly resourceLoader: "signed_package_resource_loader";
  readonly eventBridge: "beeloop_event_bridge";
  readonly implementationStatus: "contract_skeleton";
}

export function createPiSessionPlan({ runRequest, capabilityToken }: PiSessionPlanInput): PiSessionPlan {
  return {
    runtimeAdapter: "pi",
    runId: capabilityToken.runId,
    agentId: runRequest.agentId,
    mode: runRequest.mode,
    noTools: piAdapterSecurityConfig.noTools,
    toolBridge: "beeloop_tool_proxy",
    modelBoundary: "beeloop_model_gateway",
    resourceLoader: "signed_package_resource_loader",
    eventBridge: "beeloop_event_bridge",
    implementationStatus: "contract_skeleton"
  };
}
