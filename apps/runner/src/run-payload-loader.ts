import type { CapabilityToken, JsonObject, RunRequest } from "@crewbeelab/beeloop-sdk";

export interface RunnerPayload {
  readonly runId: string;
  readonly runRequest: RunRequest;
  readonly permissionBoundaryRef: string;
  readonly capabilityToken?: CapabilityToken;
  readonly packageBundle: JsonObject;
  readonly contextBundle: JsonObject;
}

export interface RunnerPayloadLoadPlan {
  readonly source: "control_plane_prepared_payload";
  readonly requiredFields: readonly string[];
  readonly packageBundleMode: "read_only";
  readonly validatesRunPermissionBoundary: true;
  readonly capabilityTokenIsOptionalBoundaryCarrier: true;
  readonly implementationStatus: "contract_skeleton";
}

export const runnerPayloadRequiredFields = [
  "runRequest",
  "runId",
  "permissionBoundaryRef",
  "packageBundle",
  "contextBundle"
] as const;

export const runnerPayloadLoadPlan: RunnerPayloadLoadPlan = {
  source: "control_plane_prepared_payload",
  requiredFields: runnerPayloadRequiredFields,
  packageBundleMode: "read_only",
  validatesRunPermissionBoundary: true,
  capabilityTokenIsOptionalBoundaryCarrier: true,
  implementationStatus: "contract_skeleton"
};

export function describeRunnerPayload(payload: RunnerPayload): Pick<RunRequest, "sessionId" | "workspaceId"> & { readonly runId: string; readonly packageId: string; readonly permissionBoundaryRef: string } {
  return {
    runId: payload.runId,
    sessionId: payload.runRequest.sessionId,
    packageId: payload.runRequest.packageRef.id,
    workspaceId: payload.runRequest.workspaceId,
    permissionBoundaryRef: payload.permissionBoundaryRef
  };
}
