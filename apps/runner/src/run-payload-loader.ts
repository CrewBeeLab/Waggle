import type { CapabilityToken, JsonObject, RunRequest } from "@crewbeelab/beeloop-sdk";

export interface RunnerPayload {
  readonly runRequest: RunRequest;
  readonly capabilityToken: CapabilityToken;
  readonly packageBundle: JsonObject;
  readonly contextBundle: JsonObject;
}

export interface RunnerPayloadLoadPlan {
  readonly source: "control_plane_prepared_payload";
  readonly requiredFields: readonly string[];
  readonly packageBundleMode: "read_only";
  readonly validatesCapabilityToken: true;
  readonly implementationStatus: "contract_skeleton";
}

export const runnerPayloadRequiredFields = [
  "runRequest",
  "capabilityToken",
  "packageBundle",
  "contextBundle"
] as const;

export const runnerPayloadLoadPlan: RunnerPayloadLoadPlan = {
  source: "control_plane_prepared_payload",
  requiredFields: runnerPayloadRequiredFields,
  packageBundleMode: "read_only",
  validatesCapabilityToken: true,
  implementationStatus: "contract_skeleton"
};

export function describeRunnerPayload(payload: RunnerPayload): Pick<RunRequest, "agentId" | "mode" | "workspaceId"> & { readonly runId: string } {
  return {
    runId: payload.capabilityToken.runId,
    agentId: payload.runRequest.agentId,
    mode: payload.runRequest.mode,
    workspaceId: payload.runRequest.workspaceId
  };
}
