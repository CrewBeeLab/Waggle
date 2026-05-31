import type { AgentSessionRecord, AgentSessionWorld, ExecutionEnvironmentRef, JsonObject, NativeRuntimeSessionRef, SandboxInstanceRef, SessionContext, SessionPermissionState } from "@crewbeelab/waggle-protocol";

export interface ResolveSessionWorldInput {
  readonly session: AgentSessionRecord;
  readonly context?: SessionContext;
  readonly environment?: ExecutionEnvironmentRef;
  readonly sandboxRefs?: readonly (string | SandboxInstanceRef)[];
  readonly nativeRuntimeRefs?: readonly NativeRuntimeSessionRef[];
  readonly permissionState?: SessionPermissionState;
  readonly availableTools?: readonly JsonObject[];
  readonly recentTraceRefs?: NonNullable<AgentSessionWorld["recentTraceRefs"]>;
}

export function resolveSessionWorld(input: ResolveSessionWorldInput): AgentSessionWorld {
  const context: SessionContext = input.context ?? {
    sessionId: input.session.id,
    messages: [],
    summaries: [],
    memoryRefs: [],
    productContextRefs: [],
    toolCallHistoryRefs: [],
    businessEffectRefs: []
  };
  const environment: ExecutionEnvironmentRef = input.environment ?? {
    environmentId: input.session.environmentId,
    type: "product_api",
    ownerSessionId: input.session.id,
    workspaceId: input.session.workspaceId,
    lifecycle: "session",
    metadata: {}
  };
  const permissionState: SessionPermissionState = input.permissionState ?? {
    sessionId: input.session.id,
    packageId: input.session.packageRef.id,
    packageVersion: input.session.packageRef.version,
    productId: input.session.productId,
    defaultDecision: "deny",
    activeRunPermissionBoundaryIds: []
  };

  return {
    session: input.session,
    context,
    environment,
    sandboxRefs: input.sandboxRefs ?? [],
    nativeRuntimeRefs: input.nativeRuntimeRefs ?? [],
    permissionState,
    ...(input.availableTools === undefined ? {} : { availableTools: input.availableTools }),
    ...(input.recentTraceRefs === undefined ? {} : { recentTraceRefs: input.recentTraceRefs })
  };
}

export const sessionWorldResolverPlan = {
  resolves: ["SessionContext", "ExecutionEnvironmentRef", "SandboxInstanceRef", "NativeRuntimeSessionRef", "SessionPermissionState", "AvailableTools", "RecentTraceRefs"],
  defaultDecision: "deny",
  implementationStatus: "contract_skeleton"
} as const;
