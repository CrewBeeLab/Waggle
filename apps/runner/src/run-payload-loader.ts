import type { JsonObject, RunPermissionBoundary, RunRequest } from "@crewbeelab/waggle-protocol";

export interface RunnerPayload {
  readonly runId: string;
  readonly runRequest: RunRequest;
  readonly runPermissionBoundary: RunPermissionBoundary;
  readonly packageBundle: JsonObject;
  readonly contextBundle: JsonObject;
}

export interface RunnerPayloadLoadPlan {
  readonly source: "control_plane_prepared_payload";
  readonly requiredFields: readonly string[];
  readonly packageBundleMode: "read_only";
  readonly validatesRunPermissionBoundary: true;
  readonly implementationStatus: "contract_skeleton";
}

export const runnerPayloadRequiredFields = [
  "runRequest",
  "runId",
  "runPermissionBoundary",
  "packageBundle",
  "contextBundle"
] as const;

export const runnerPayloadLoadPlan: RunnerPayloadLoadPlan = {
  source: "control_plane_prepared_payload",
  requiredFields: runnerPayloadRequiredFields,
  packageBundleMode: "read_only",
  validatesRunPermissionBoundary: true,
  implementationStatus: "contract_skeleton"
};

export function describeRunnerPayload(payload: RunnerPayload): Pick<RunRequest, "sessionId" | "workspaceId"> & { readonly runId: string; readonly packageId: string; readonly runPermissionBoundaryId: string } {
  return {
    runId: payload.runId,
    sessionId: payload.runRequest.sessionId,
    packageId: payload.runPermissionBoundary.packageId,
    workspaceId: payload.runRequest.workspaceId,
    runPermissionBoundaryId: payload.runPermissionBoundary.boundaryId
  };
}
