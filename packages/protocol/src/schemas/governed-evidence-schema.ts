import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const governedRunEvidenceResponseSchemaDescriptor = createSdkSchemaDescriptor("GovernedRunEvidenceResponse", "waggle.sdk.GovernedRunEvidenceResponse");

const timestamp = { type: "string", format: "date-time" } satisfies JsonSchema;
const detailBase = { occurredAt: timestamp };

export const governedRunEvidenceResponseJsonSchema = {
  $id: governedRunEvidenceResponseSchemaDescriptor.id,
  type: "object",
  required: ["schemaVersion", "capability", "scope", "status", "createdAt", "availableAt", "availability", "summary", "details", "detailCount", "truncated", "retention", "redaction"],
  properties: {
    schemaVersion: { const: "waggle.governed_evidence.v1" },
    capability: { type: "object", required: ["id", "version"], properties: { id: { const: "governed_run_evidence" }, version: { const: "v1" } }, additionalProperties: false },
    scope: { type: "object", required: ["projectId", "sessionId", "runId"], properties: { projectId: { type: "string" }, sessionId: { type: "string" }, runId: { type: "string" } }, additionalProperties: false },
    status: { enum: ["pending", "succeeded", "failed", "cancelled", "expired"] },
    createdAt: timestamp,
    availableAt: timestamp,
    availability: { enum: ["partial", "complete"] },
    summary: {
      type: "object",
      required: ["outcome", "validation", "stageCount", "approvalCounts", "policyCounts", "artifactCount", "changeCount"],
      properties: {
        outcome: { enum: ["pending", "succeeded", "failed", "cancelled", "expired"] },
        validation: { enum: ["pending", "passed", "failed", "not_available"] },
        stageCount: { type: "integer", minimum: 0 },
        approvalCounts: countObject(["required", "approved", "denied", "pending"]),
        policyCounts: countObject(["allowed", "confirmationRequired", "denied"]),
        artifactCount: { type: "integer", minimum: 0 },
        changeCount: { type: "integer", minimum: 0 }
      },
      additionalProperties: false
    },
    details: {
      type: "array",
      items: {
        oneOf: [
          detailSchema("stage", { stage: { enum: ["accepted", "preparing", "executing", "governed_tool_use", "waiting_for_approval", "finalizing", "terminal"] }, status: detailStatus() }),
          detailSchema("verification", { category: { enum: ["runtime_result", "tool_execution", "artifact_integrity", "change_review"] }, status: { enum: ["pending", "passed", "failed", "not_available"] }, count: { type: "integer", minimum: 0 } }),
          detailSchema("decision", { category: { enum: ["approval", "policy"] }, outcome: { enum: ["approved", "denied", "allowed", "confirmation_required", "pending"] }, count: { type: "integer", minimum: 0 } }),
          detailSchema("artifact", { resource: { const: "project_artifact_center" }, artifactKind: { enum: ["document", "data", "image", "archive", "binary", "unknown"] }, status: { enum: ["available", "missing", "unavailable"] } }),
          detailSchema("change", { resource: { const: "run_changes" }, status: { const: "available" } })
        ]
      }
    },
    detailCount: { type: "integer", minimum: 0 },
    truncated: { type: "boolean" },
    nextCursor: { type: "string" },
    retention: { type: "object", required: ["mode", "projectStatus"], properties: { mode: { const: "project_lifecycle" }, projectStatus: { const: "active" } }, additionalProperties: false },
    redaction: { type: "object", required: ["secretsIncluded", "promptsIncluded", "rawTraceIncluded", "toolPayloadsIncluded", "fileContentIncluded", "internalExecutionIdsIncluded"], properties: Object.fromEntries(["secretsIncluded", "promptsIncluded", "rawTraceIncluded", "toolPayloadsIncluded", "fileContentIncluded", "internalExecutionIdsIncluded"].map((key) => [key, { const: false }])), additionalProperties: false }
  },
  additionalProperties: false
} satisfies JsonSchema;

function countObject(keys: readonly string[]): JsonSchema {
  return { type: "object", required: keys, properties: Object.fromEntries(keys.map((key) => [key, { type: "integer", minimum: 0 }])), additionalProperties: false };
}

function detailStatus(): JsonSchema { return { enum: ["pending", "passed", "failed", "denied", "not_available", "available"] }; }

function detailSchema(kind: string, properties: Record<string, JsonSchema>): JsonSchema {
  return { type: "object", required: ["kind", ...Object.keys(properties), "occurredAt"], properties: { kind: { const: kind }, ...properties, ...detailBase }, additionalProperties: false };
}
