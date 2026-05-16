export type BeeLoopRuntimeErrorCategory =
  | "package_load_failed"
  | "context_pack_failed"
  | "model_gateway_failed"
  | "model_stream_timeout"
  | "tool_permission_denied"
  | "tool_schema_invalid"
  | "tool_proxy_failed"
  | "tool_timeout"
  | "agent_loop_failed"
  | "sandbox_timeout"
  | "sandbox_evicted"
  | "callback_failed"
  | "trace_persist_failed";

export interface PiRuntimeErrorMappingPlan {
  readonly categories: readonly BeeLoopRuntimeErrorCategory[];
  readonly failClosedOnPermissionUnknown: true;
  readonly failClosedOnPackagePolicyReadFailure: true;
  readonly failClosedOnTracePersistFailure: true;
  readonly sanitizedErrorForModel: true;
  readonly implementationStatus: "contract_skeleton";
}

export const piRuntimeErrorMappingPlan: PiRuntimeErrorMappingPlan = {
  categories: [
    "package_load_failed",
    "context_pack_failed",
    "model_gateway_failed",
    "model_stream_timeout",
    "tool_permission_denied",
    "tool_schema_invalid",
    "tool_proxy_failed",
    "tool_timeout",
    "agent_loop_failed",
    "sandbox_timeout",
    "sandbox_evicted",
    "callback_failed",
    "trace_persist_failed"
  ],
  failClosedOnPermissionUnknown: true,
  failClosedOnPackagePolicyReadFailure: true,
  failClosedOnTracePersistFailure: true,
  sanitizedErrorForModel: true,
  implementationStatus: "contract_skeleton"
};
