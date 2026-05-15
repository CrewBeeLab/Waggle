export interface PiToolBridgePlan {
  readonly bridge: "beeloop_tool_proxy";
  readonly intercepts: "all_pi_tool_calls";
  readonly forwardsCapabilityToken: true;
  readonly builtinTools: "disabled";
  readonly arbitraryToolExecution: "denied";
  readonly implementationStatus: "contract_skeleton";
}

export const piToolBridgePlan: PiToolBridgePlan = {
  bridge: "beeloop_tool_proxy",
  intercepts: "all_pi_tool_calls",
  forwardsCapabilityToken: true,
  builtinTools: "disabled",
  arbitraryToolExecution: "denied",
  implementationStatus: "contract_skeleton"
};

export const piToolBridgeDecisionPoints = [
  "normalize PI tool call",
  "attach run-scoped capability token",
  "send request to BeeLoop Tool Proxy",
  "wait for Permission Guard allow/ask/deny",
  "return redacted result or denial event to PI"
] as const;
