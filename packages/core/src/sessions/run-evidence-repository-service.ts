import type { ConfirmationResult, JsonObject, RunEvent, RunPermissionBoundary, RunTraceEvent } from "@crewbeelab/waggle-protocol";
import { scheduleDurableCallbackEvent } from "../events/durable-callbacks.js";
import type { AuditRecord, PermissionDecisionRecord, ToolCallRecord, WaggleRepositories } from "../storage/repositories.js";
import { storageRecordToRunPermissionBoundary } from "./run-permission-boundary-repository-service.js";

export interface RunPermissionView {
  readonly runPermissionBoundary?: RunPermissionBoundary;
  readonly permissionDecisions: readonly PermissionDecisionRecord[];
}

export class RunEvidenceRepositoryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "agentRuns" | "productIntegrations" | "runProviderSurfaces" | "traceEvents" | "auditRecords" | "toolCalls" | "permissionDecisions" | "runPermissionBoundaries" | "workspaceFileOperations" | "outboxEvents" | "callbackDeliveries">) {}

  async listProductRunEvents(runId: string): Promise<readonly RunEvent[]> {
    const run = await this.repositories.agentRuns.get(runId);
    if (run === undefined) return [];
    const events = await this.listTraceEvents(runId);
    return events.flatMap((event) => {
      const type = productRunEventType(event.type);
      if (type === undefined) return [];
      return [{
        id: event.id,
        runId: event.runId,
        sessionId: run.sessionId,
        sequence: event.sequence,
        type,
        timestamp: event.timestamp,
        payload: sanitizeProductRunEventPayload(type, event.payload),
        visibility: "product" as const
      }];
    });
  }

  async listTraceEvents(runId: string): Promise<readonly RunTraceEvent[]> {
    const events = await this.repositories.traceEvents.list();
    return events.filter((event) => event.runId === runId).sort((left, right) => left.sequence - right.sequence);
  }

  async listAuditRecords(runId: string): Promise<readonly AuditRecord[]> {
    const records = await this.repositories.auditRecords.list();
    return records.filter((record) => record.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listToolCalls(runId: string): Promise<readonly ToolCallRecord[]> {
    const toolCalls = await this.repositories.toolCalls.list();
    return toolCalls.filter((toolCall) => toolCall.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listPermissionDecisions(runId: string): Promise<readonly PermissionDecisionRecord[]> {
    const decisions = await this.repositories.permissionDecisions.list();
    return decisions.filter((decision) => decision.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listWorkspaceFileOperations(runId: string) {
    const operations = await this.repositories.workspaceFileOperations.list();
    return operations.filter((operation) => operation.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listWorkspaceArtifacts(runId: string): Promise<readonly JsonObject[]> {
    const operations = await this.listWorkspaceFileOperations(runId);
    return operations
      .filter((operation) => operation.operation === "artifact" && operation.decision === "allow")
      .map((operation) => ({
        id: `artifact_${operation.toolCallId}`,
        projectId: operation.projectId,
        workspaceId: operation.workspaceId,
        runId: operation.runId,
        toolCallId: operation.toolCallId,
        path: operation.path,
        ...(operation.afterHash === undefined ? {} : { contentHash: operation.afterHash }),
        createdAt: operation.createdAt
      }));
  }

  async getWorkspaceDiffSummary(runId: string): Promise<JsonObject> {
    const operations = await this.listWorkspaceFileOperations(runId);
    const patchOperations = operations.filter((operation) => (operation.operation === "patch" || operation.operation === "revert") && operation.decision === "allow");
    const changedFiles = [...new Set(patchOperations.flatMap((operation) => operation.path?.split(",").filter((value) => value.length > 0) ?? []))];
    return {
      changedFiles,
      operations: patchOperations.map((operation) => ({ id: operation.id, toolCallId: operation.toolCallId, operation: operation.operation, path: operation.path, decision: operation.decision, reason: operation.reason, diffRef: operation.diffRef, createdAt: operation.createdAt }))
    };
  }

  async getPermissionView(runId: string): Promise<RunPermissionView> {
    const runPermissionBoundary = await this.getBoundaryForRun(runId);
    return {
      ...(runPermissionBoundary === undefined ? {} : { runPermissionBoundary }),
      permissionDecisions: await this.listPermissionDecisions(runId)
    };
  }

  async recordConfirmation(runId: string, confirmation: ConfirmationResult, createdAt = new Date().toISOString()): Promise<{ readonly runId: string; readonly confirmation: ConfirmationResult; readonly auditRef: string; readonly traceRef: string }> {
    const sequence = await this.nextTraceSequence(runId);
    const traceRef = `trace_${runId}_${sequence}`;
    const auditRef = `audit_${runId}_confirmation_${sequence}`;
    await this.repositories.traceEvents.create({
      id: traceRef,
      runId,
      sequence,
      timestamp: createdAt,
      type: "confirmation.recorded",
      actor: "product",
      payload: confirmationPayload(confirmation),
      redactionLevel: "partial"
    });
    await this.repositories.auditRecords.create({
      id: auditRef,
      runId,
      actor: "product_backend",
      action: "confirmation.recorded",
      subject: { runId, proposalId: confirmation.proposalId, decision: confirmation.decision },
      details: confirmationPayload(confirmation),
      createdAt
    });
    const run = await this.repositories.agentRuns.get(runId);
    if (run !== undefined) {
      await scheduleDurableCallbackEvent(this.repositories, {
        aggregateType: "confirmation",
        aggregateId: confirmation.proposalId,
        productId: run.productId,
        runId,
        eventType: "confirmation.recorded",
        payload: { runId, confirmation: confirmationPayload(confirmation), traceRef, auditRef },
        now: createdAt
      });
    }
    return { runId, confirmation, auditRef, traceRef };
  }

  private async getBoundaryForRun(runId: string): Promise<RunPermissionBoundary | undefined> {
    const boundaries = await this.repositories.runPermissionBoundaries.list();
    const record = boundaries.find((boundary) => boundary.runId === runId);
    return record === undefined ? undefined : storageRecordToRunPermissionBoundary(record);
  }

  private async nextTraceSequence(runId: string): Promise<number> {
    const events = await this.listTraceEvents(runId);
    return events.reduce((max, event) => Math.max(max, event.sequence), 0) + 1;
  }
}

const directProductRunEventTypes = new Set([
  "run.created",
  "run.session_resolved",
  "run.package_loaded",
  "run.permission_boundary_compiled",
  "run.context_packed",
  "run.worker_scheduled",
  "run.started",
  "message.delta",
  "message.completed",
  "tool.call.started",
  "tool.call.completed",
  "tool.call.failed",
  "tool.call.denied",
  "permission.decision.recorded",
  "artifact.created",
  "business_effect.proposed",
  "confirmation.requested",
  "confirmation.recorded",
  "run.succeeded",
  "run.failed",
  "run.cancelled",
  "run.expired",
  "run.completed"
]);

function productRunEventType(traceType: string): string | undefined {
  if (directProductRunEventTypes.has(traceType)) return traceType;
  if (traceType === "run.waiting_for_confirmation") return "confirmation.requested";
  if (traceType === "pi.message_update") return "message.delta";
  if (traceType === "pi.message_end") return "message.completed";
  if (traceType === "pi.tool_execution_start") return "tool.call.started";
  if (traceType === "pi.tool_execution_end") return "tool.call.completed";
  return undefined;
}

function sanitizeProductRunEventPayload(type: string, payload: JsonObject): JsonObject {
  const sanitized = sanitizeJsonObject(payload);
  if (type === "confirmation.requested") return { ...sanitized, confirmationRequired: true };
  return sanitized;
}

function sanitizeJsonObject(value: JsonObject): JsonObject {
  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    sanitized[key] = sensitiveKey(key) ? "[redacted]" : sanitizeJsonValue(entry);
  }
  return sanitized as JsonObject;
}

function sanitizeJsonValue(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonValue(item));
  if (typeof value === "object") return sanitizeJsonObject(value as JsonObject);
  return String(value);
}

function sensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return normalized.includes("secret") || normalized.includes("token") || normalized.includes("password") || normalized.includes("apikey") || normalized === "api_key";
}

function confirmationPayload(confirmation: ConfirmationResult): JsonObject {
  return {
    proposalId: confirmation.proposalId,
    decision: confirmation.decision,
    confirmedBy: confirmation.confirmedBy,
    ...(confirmation.productExecution === undefined ? {} : { productExecution: { status: confirmation.productExecution.status, businessEffectIds: [...confirmation.productExecution.businessEffectIds] } }),
    ...(confirmation.metadata === undefined ? {} : { metadata: confirmation.metadata })
  };
}
