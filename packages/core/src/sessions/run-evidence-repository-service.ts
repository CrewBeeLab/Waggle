import type { AgentRunRecord, ConfirmationResult, JsonObject, ProjectRecord, RunEvent, RunEventCorrelation, RunEventSource, RunPermissionBoundary, RunTraceEvent, ToolCallPublicView, ToolDefinition, ToolEffect, ToolFailure, ToolPreview, WorkspaceDiffSnapshot, WorkspaceFileOperation } from "@crewbeelab/waggle-protocol";
import { scheduleDurableCallbackEvent } from "../events/durable-callbacks.js";
import type { AuditRecord, PermissionDecisionRecord, ToolCallRecord, WaggleRepositories } from "../storage/repositories.js";
import { storageRecordToRunPermissionBoundary } from "./run-permission-boundary-repository-service.js";

export interface RunPermissionView {
  readonly runPermissionBoundary?: RunPermissionBoundary;
  readonly permissionDecisions: readonly PermissionDecisionRecord[];
}

export class RunEvidenceRepositoryService {
  readonly #workspaceProjectionLocks = new Map<string, Promise<void>>();
  readonly #productProjectionCaches = new Map<string, ProductRunProjectionCache>();
  readonly #productProjectionInitializations = new Map<string, Promise<ProductRunProjectionCache | undefined>>();

  constructor(private readonly repositories: Pick<WaggleRepositories, "agentRuns" | "projects" | "productIntegrations" | "runProviderSurfaces" | "traceEvents" | "auditRecords" | "toolCalls" | "permissionDecisions" | "runPermissionBoundaries" | "workspaceDiffSnapshots" | "workspaceFileOperations" | "toolDefinitions" | "outboxEvents" | "callbackDeliveries">) {}

  async listProductRunEvents(runId: string, afterSequence = 0, options: { readonly fresh?: boolean } = {}): Promise<readonly RunEvent[]> {
    const cache = await this.getOrCreateProductProjectionCache(runId);
    if (cache === undefined) return [];
    if (afterSequence === 0 && cache.lastTraceSequence > 0) {
      await this.ensureWorkspaceOperationTraceEvents(runId);
      cache.lastRefreshedAt = 0;
    }
    if (options.fresh === true) cache.lastRefreshedAt = 0;
    await this.refreshProductProjectionCache(cache);
    cache.lastAccessedAt = Date.now();
    return afterSequence <= 0 ? cache.events : cache.events.filter((event) => event.sequence > afterSequence);
  }

  private async getOrCreateProductProjectionCache(runId: string): Promise<ProductRunProjectionCache | undefined> {
    const cached = this.#productProjectionCaches.get(runId);
    if (cached !== undefined) return cached;
    const existing = this.#productProjectionInitializations.get(runId);
    if (existing !== undefined) return existing;
    const initialization = (async () => {
      const run = await this.repositories.agentRuns.get(runId);
      if (run === undefined) return undefined;
      await this.ensureWorkspaceOperationTraceEvents(runId);
      const [toolDefinitions, project] = await Promise.all([
        this.repositories.toolDefinitions.list(),
        run.projectId === undefined ? undefined : this.repositories.projects.get(run.projectId)
      ]);
      const cache: ProductRunProjectionCache = {
        run,
        toolDefinitions,
        projectionMode: toolProjectionMode(project),
        messageProjection: createPublicMessageProjectionState(),
        toolProjection: createPublicToolProjectionState(),
        events: [],
        lastTraceSequence: 0,
        lastRefreshedAt: 0,
        lastAccessedAt: Date.now()
      };
      this.#productProjectionCaches.set(runId, cache);
      this.evictProductProjectionCaches();
      return cache;
    })();
    this.#productProjectionInitializations.set(runId, initialization);
    try {
      return await initialization;
    } finally {
      if (this.#productProjectionInitializations.get(runId) === initialization) this.#productProjectionInitializations.delete(runId);
    }
  }

  private async refreshProductProjectionCache(cache: ProductRunProjectionCache): Promise<void> {
    if (cache.refresh !== undefined) return cache.refresh;
    if (Date.now() - cache.lastRefreshedAt < productProjectionRefreshIntervalMs) return;
    const refresh = (async () => {
      const traceEvents = await this.repositories.traceEvents.query({ runIds: [cache.run.id], afterSequence: cache.lastTraceSequence });
      for (const event of traceEvents) {
        observeMessageBoundary(cache.messageProjection, event);
        const type = productRunEventType(event.type);
        if (type !== undefined) {
          const payload = sanitizeProductRunEventPayload(type, event, cache.toolDefinitions, cache.messageProjection, cache.toolProjection, cache.projectionMode);
          if (payload !== undefined) {
            const correlation = runEventCorrelation(payload);
            cache.events.push({
              id: event.id,
              eventId: event.id,
              runId: event.runId,
              sessionId: cache.run.sessionId,
              ...(cache.run.projectId === undefined ? {} : { projectId: cache.run.projectId }),
              sequence: event.sequence,
              type,
              timestamp: event.timestamp,
              payload,
              source: runEventSource(event.actor, type),
              visibility: "product",
              redactionLevel: event.redactionLevel,
              ...(correlation === undefined ? {} : { correlation }),
              schemaVersion: "waggle.run_event.v1.1"
            });
          }
        }
        cache.lastTraceSequence = Math.max(cache.lastTraceSequence, event.sequence);
      }
      cache.lastRefreshedAt = Date.now();
    })();
    cache.refresh = refresh;
    try {
      await refresh;
    } finally {
      if (cache.refresh === refresh) delete cache.refresh;
    }
  }

  private evictProductProjectionCaches(): void {
    while (this.#productProjectionCaches.size > productProjectionCacheLimit) {
      const oldest = [...this.#productProjectionCaches.entries()].sort((left, right) => left[1].lastAccessedAt - right[1].lastAccessedAt)[0];
      if (oldest === undefined) return;
      this.#productProjectionCaches.delete(oldest[0]);
    }
  }

  private async ensureWorkspaceOperationTraceEvents(runId: string): Promise<void> {
    const previous = this.#workspaceProjectionLocks.get(runId) ?? Promise.resolve();
    const current = previous.then(async () => {
      const [events, operations] = await Promise.all([
        this.repositories.traceEvents.query({ runIds: [runId], types: ["workspace.operation.recorded"] }),
        this.listWorkspaceFileOperations(runId)
      ]);
      const existingIds = new Set(events.map((event) => event.id));
      for (const operation of operations) {
        const id = `workspace_operation_${operation.id}`;
        if (existingIds.has(id)) continue;
        await this.repositories.traceEvents.append({
          id,
          runId,
          timestamp: operation.createdAt,
          type: "workspace.operation.recorded",
          actor: "tool",
          payload: workspaceOperationTracePayload(operation),
          redactionLevel: "partial"
        });
        existingIds.add(id);
      }
    });
    this.#workspaceProjectionLocks.set(runId, current);
    try {
      await current;
    } finally {
      if (this.#workspaceProjectionLocks.get(runId) === current) this.#workspaceProjectionLocks.delete(runId);
    }
  }

  async listTraceEvents(runId: string): Promise<readonly RunTraceEvent[]> {
    return this.repositories.traceEvents.query({ runIds: [runId] });
  }

  async listPublicTraceEvents(runId: string): Promise<readonly RunTraceEvent[]> {
    return (await this.listTraceEvents(runId)).map((event) => ({
      ...event,
      payload: publicTracePayload(event),
      redactionLevel: "full"
    }));
  }

  async listAuditRecords(runId: string): Promise<readonly AuditRecord[]> {
    const records = await this.repositories.auditRecords.list();
    return records.filter((record) => record.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listPublicAuditRecords(runId: string): Promise<readonly JsonObject[]> {
    return (await this.listAuditRecords(runId)).map((record) => ({
      id: record.id,
      runId: record.runId,
      actor: record.actor,
      action: record.action,
      subject: sanitizeJsonObject(record.subject),
      details: { recordRef: record.id },
      createdAt: record.createdAt
    }));
  }

  async listToolCalls(runId: string): Promise<readonly ToolCallRecord[]> {
    const toolCalls = await this.repositories.toolCalls.list();
    return toolCalls.filter((toolCall) => toolCall.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listPublicToolCalls(runId: string): Promise<readonly JsonObject[]> {
    const run = await this.repositories.agentRuns.get(runId);
    const [toolCalls, toolDefinitions, events, project] = await Promise.all([
      this.listToolCalls(runId),
      this.repositories.toolDefinitions.list(),
      this.listTraceEvents(runId),
      run?.projectId === undefined ? undefined : this.repositories.projects.get(run.projectId)
    ]);
    const projectionMode = toolProjectionMode(project);
    return toolCalls.map((toolCall) => {
      const toolDefinition = toolDefinitions.find((definition) => definition.name === toolCall.toolName);
      const status: ToolCallPublicView["status"] = toolCall.status === "executed" ? "succeeded" : toolCall.status === "denied" ? "denied" : toolCall.status === "failed" ? "failed" : "running";
      const durationMs = toolCallDurationMs(events, toolCall.id);
      const failure = toolCallFailure(events, toolCall.id);
      const sensitiveValues = collectSensitiveValues(toolCall.input, toolDefinition);
      return {
        id: toolCall.id,
        runId: toolCall.runId,
        ...(projectionMode === "direct" ? { toolName: toolCall.toolName } : {}),
        status: toolCall.status,
        createdAt: toolCall.createdAt,
        publicView: buildToolCallPublicView({ mode: projectionMode, toolCallId: toolCall.id, toolName: toolCall.toolName, ...(toolDefinition === undefined ? {} : { toolDefinition }), status, input: toolCall.input, ...(toolCall.output === undefined ? {} : { output: toolCall.output }), ...(durationMs === undefined ? {} : { durationMs }), ...(failure === undefined ? {} : { failure }), sensitiveValues })
      };
    });
  }

  async listPermissionDecisions(runId: string): Promise<readonly PermissionDecisionRecord[]> {
    const decisions = await this.repositories.permissionDecisions.list();
    return decisions.filter((decision) => decision.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listWorkspaceFileOperations(runId: string) {
    const operations = await this.repositories.workspaceFileOperations.list();
    return operations.filter((operation) => operation.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listWorkspaceDiffSnapshots(runId: string): Promise<readonly WorkspaceDiffSnapshot[]> {
    const snapshots = await this.repositories.workspaceDiffSnapshots.list();
    return snapshots.filter((snapshot) => snapshot.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async getWorkspaceDiffSnapshot(runId: string, diffId: string): Promise<WorkspaceDiffSnapshot | undefined> {
    const snapshot = await this.repositories.workspaceDiffSnapshots.get(diffId);
    return snapshot?.runId === runId ? snapshot : undefined;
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
    const snapshots = await this.listWorkspaceDiffSnapshots(runId);
    const changedFiles = [...new Set([
      ...snapshots.flatMap((snapshot) => snapshot.files.map((file) => file.path)),
      ...patchOperations.flatMap((operation) => operation.path?.split(",").filter((value) => value.length > 0) ?? [])
    ])];
    return {
      changedFiles,
      additions: snapshots.reduce((total, snapshot) => total + snapshot.additions, 0),
      deletions: snapshots.reduce((total, snapshot) => total + snapshot.deletions, 0),
      snapshots: snapshots.map((snapshot) => workspaceDiffSnapshotSummary(snapshot)),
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
    const trace = await this.repositories.traceEvents.append({
      runId,
      timestamp: createdAt,
      type: "confirmation.recorded",
      actor: "product",
      payload: confirmationPayload(confirmation),
      redactionLevel: "partial"
    });
    const traceRef = trace.id;
    const auditRef = `audit_${runId}_confirmation_${trace.sequence}`;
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

}

const productProjectionRefreshIntervalMs = 200;
const productProjectionCacheLimit = 32;

interface ProductRunProjectionCache {
  readonly run: AgentRunRecord;
  readonly toolDefinitions: readonly ToolDefinition[];
  readonly projectionMode: ToolProjectionMode;
  readonly messageProjection: PublicMessageProjectionState;
  readonly toolProjection: PublicToolProjectionState;
  readonly events: RunEvent[];
  lastTraceSequence: number;
  lastRefreshedAt: number;
  lastAccessedAt: number;
  refresh?: Promise<void>;
}

const directProductRunEventTypes = new Set([
  "run.created",
  "run.session_resolved",
  "run.package_loaded",
  "run.permission_boundary_compiled",
  "run.context_packed",
  "run.worker_scheduled",
  "run.started",
  "run.progress",
  "run.loop.phase_changed",
  "message.part.started",
  "message.part.delta",
  "message.part.completed",
  "message.delta",
  "message.completed",
  "tool.call.started",
  "tool.call.input.available",
  "tool.call.output.delta",
  "tool.call.completed",
  "tool.call.failed",
  "tool.call.denied",
  "permission.decision",
  "permission.decision.recorded",
  "artifact.created",
  "diff.created",
  "workspace.operation.recorded",
  "business_effect.proposed",
  "confirmation.required",
  "confirmation.requested",
  "confirmation.recorded",
  "confirmation.resolved",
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
  // RuntimeToolExecutor owns the canonical public tool lifecycle. PI emits its
  // own execution callbacks around that boundary; projecting both produces
  // duplicate, information-regressing public events for the same toolCallId.
  if (traceType === "tool.call_started") return "tool.call.started";
  if (traceType === "tool.permission_decision") return "permission.decision.recorded";
  if (traceType === "tool.result") return "tool.call.completed";
  if (traceType === "tool.error") return "tool.call.failed";
  if (traceType === "confirmation.received") return "confirmation.recorded";
  return undefined;
}

function runEventSource(actor: RunTraceEvent["actor"], type: string): RunEventSource {
  if (type === "workspace.operation.recorded") return "workspace_guard";
  if (actor === "tool" || actor === "permission_guard") return "tool_proxy";
  if (actor === "product") return "provider";
  if (actor === "agent") return "runtime";
  return actor;
}

function runEventCorrelation(payload: JsonObject): RunEventCorrelation | undefined {
  const correlation: Record<string, string> = {};
  for (const key of ["messageId", "messagePartId", "toolCallId", "permissionDecisionId", "confirmationId", "workspaceOperationId", "diffId", "artifactId", "proposalId", "runProviderSurfaceId", "runPermissionBoundaryId"] as const) {
    const value = readString(payload, key);
    if (value !== undefined) correlation[key] = value;
  }
  return Object.keys(correlation).length === 0 ? undefined : correlation as RunEventCorrelation;
}

interface PublicMessageProjectionState {
  activeMessageId?: string;
  readonly partIds: Map<string, string>;
}

type ToolProjectionMode = "direct" | "product";

interface PublicToolProjectionEntry {
  readonly input?: JsonObject;
  readonly startedAt?: string;
  readonly sensitiveValues: readonly string[];
}

interface PublicToolProjectionState {
  readonly calls: Map<string, PublicToolProjectionEntry>;
}

function createPublicToolProjectionState(): PublicToolProjectionState {
  return { calls: new Map() };
}

function toolProjectionMode(project: ProjectRecord | undefined): ToolProjectionMode {
  return project?.metadata?.createdFromTemplate === "desktop-default" ? "direct" : "product";
}

function createPublicMessageProjectionState(): PublicMessageProjectionState {
  return { partIds: new Map() };
}

function observeMessageBoundary(state: PublicMessageProjectionState, event: RunTraceEvent): void {
  if (event.type !== "pi.message_start") return;
  const message = readJsonObject(event.payload, "message");
  if (readString(message, "role") !== "assistant") return;
  state.activeMessageId = `message_${event.runId}_${event.sequence}`;
  state.partIds.clear();
}

function sanitizeProductRunEventPayload(type: string, event: RunTraceEvent, toolDefinitions: readonly ToolDefinition[], messageState: PublicMessageProjectionState, toolState: PublicToolProjectionState, mode: ToolProjectionMode): JsonObject | undefined {
  const payload = event.payload;
  if (type === "run.progress") {
    const phase = readString(payload, "phase");
    const lastProgressAt = readString(payload, "lastProgressAt");
    if (!isPublicProgressPhase(phase) || lastProgressAt === undefined) return undefined;
    return { phase, lastProgressAt };
  }
  if (event.type === "pi.message_update") return projectPiMessageDelta(event, messageState);
  if (event.type === "pi.message_end") return projectPiMessageCompleted(event, messageState);
  if (type.startsWith("message.")) return projectDirectMessageEvent(type, event, messageState);
  if (type === "run.failed") return publicRunFailurePayload(payload);
  const sanitized = sanitizeJsonObject(payload);
  if (type.startsWith("tool.call.")) {
    const toolName = readString(payload, "toolName");
    const toolCallId = readString(payload, "toolCallId") ?? "tool_call_unknown";
    const toolDefinition = toolName === undefined ? undefined : toolDefinitions.find((definition) => definition.name === toolName);
    const status = type === "tool.call.started" ? "running" : type === "tool.call.completed" ? "succeeded" : type === "tool.call.denied" ? "denied" : type === "tool.call.failed" ? "failed" : "running";
    const eventInput = readJsonObject(payload, "input") ?? readJsonObject(payload, "args");
    const outputObject = readJsonObject(payload, "output");
    const previous = toolState.calls.get(toolCallId);
    const inputObject = eventInput ?? previous?.input;
    const sensitiveValues = mergeSensitiveValues(previous?.sensitiveValues ?? [], collectSensitiveValues(inputObject, toolDefinition));
    const startedAt = type === "tool.call.started" ? event.timestamp : previous?.startedAt;
    toolState.calls.set(toolCallId, {
      ...(inputObject === undefined ? {} : { input: inputObject }),
      ...(startedAt === undefined ? {} : { startedAt }),
      sensitiveValues
    });
    const durationMs = type === "tool.call.started" || startedAt === undefined ? undefined : elapsedMs(startedAt, event.timestamp);
    const failure = readToolFailure(payload);
    return {
      toolCallId,
      ...(mode !== "direct" || toolName === undefined ? {} : { toolName }),
      ...(readNumber(sanitized, "statusCode") === undefined ? {} : { statusCode: readNumber(sanitized, "statusCode") }),
      ...(Array.isArray(sanitized.schemaErrors) ? { schemaErrorCount: sanitized.schemaErrors.length } : {}),
      ...(failure === undefined ? {} : { failure }),
      publicView: buildToolCallPublicView({ mode, toolCallId, ...(toolName === undefined ? {} : { toolName }), ...(toolDefinition === undefined ? {} : { toolDefinition }), status, ...(inputObject === undefined ? {} : { input: inputObject }), ...(outputObject === undefined ? {} : { output: outputObject }), ...(durationMs === undefined ? {} : { durationMs }), ...(failure === undefined ? {} : { failure }), sensitiveValues })
    };
  }
  if (type.startsWith("confirmation.")) return { ...pickJsonFields(sanitized, ["confirmationId", "proposalId", "toolCallId", "workspaceOperationId", "kind", "owner", "title", "status", "riskLevel", "requiredReview", "allowedDecisions", "diffRef", "artifactRef", "decision", "createdAt", "decidedAt"]), ...(type === "confirmation.requested" ? { confirmationRequired: true } : {}) };
  if (type === "workspace.operation.recorded" && readString(sanitized, "operation") === "shell") return pickJsonFields(sanitized, ["workspaceOperationId", "toolCallId", "operation", "status", "decision", "diffId", "diffRef", "createdAt"]);
  return sanitized;
}

function isPublicProgressPhase(value: string | undefined): value is "preparing" | "model" | "tool" | "waiting_for_confirmation" | "finalizing" {
  return value === "preparing" || value === "model" || value === "tool" || value === "waiting_for_confirmation" || value === "finalizing";
}

function projectPiMessageDelta(event: RunTraceEvent, state: PublicMessageProjectionState): JsonObject | undefined {
  const assistantEvent = readJsonObject(event.payload, "assistantMessageEvent");
  const subtype = readString(assistantEvent, "type");
  if (subtype !== "text_delta" && subtype !== "thinking_delta") return undefined;
  const delta = truncate(readString(assistantEvent, "delta"), 16_384);
  if (delta === undefined || delta.length === 0) return undefined;
  const kind = subtype === "thinking_delta" ? "thinking" : "text";
  const contentIndex = readNumber(assistantEvent, "contentIndex") ?? 0;
  const { messageId, messagePartId } = publicMessageCorrelation(event, state, kind, contentIndex);
  return { messageId, messagePartId, kind, delta, renderHint: kind === "text" ? "markdown" : "plain_streaming" };
}

function projectPiMessageCompleted(event: RunTraceEvent, state: PublicMessageProjectionState): JsonObject | undefined {
  const message = readJsonObject(event.payload, "message");
  if (readString(message, "role") !== "assistant") return undefined;
  const content = Array.isArray(message?.content) ? message.content : [];
  const finalText = truncate(content.flatMap((part) => isJsonObject(part) && readString(part, "type") === "text" ? [readString(part, "text") ?? ""] : []).join(""), 65_536);
  const { messageId, messagePartId } = publicMessageCorrelation(event, state, "text", firstContentIndex(content, "text"));
  delete state.activeMessageId;
  state.partIds.clear();
  return { messageId, messagePartId, kind: "text", role: "assistant", status: "completed", ...(finalText === undefined || finalText.length === 0 ? {} : { finalText }), renderHint: "markdown" };
}

function projectDirectMessageEvent(type: string, event: RunTraceEvent, state: PublicMessageProjectionState): JsonObject | undefined {
  const payload = event.payload;
  const kind = readString(payload, "kind") === "thinking" ? "thinking" : "text";
  const messageId = readString(payload, "messageId") ?? state.activeMessageId ?? `message_${event.runId}_${event.sequence}`;
  const messagePartId = readString(payload, "messagePartId") ?? state.partIds.get(`${kind}:0`) ?? `${messageId}_${kind}_0`;
  state.activeMessageId = messageId;
  state.partIds.set(`${kind}:0`, messagePartId);
  if (type === "message.delta" || type === "message.part.delta") {
    const delta = truncate(readString(payload, "delta") ?? readString(payload, "content"), 16_384);
    if (delta === undefined || delta.length === 0) return undefined;
    return { messageId, messagePartId, kind, delta, ...(readNumber(payload, "deltaIndex") === undefined ? {} : { deltaIndex: readNumber(payload, "deltaIndex") }), renderHint: readString(payload, "renderHint") ?? (kind === "text" ? "markdown" : "plain_streaming") };
  }
  if (type === "message.completed" || type === "message.part.completed") {
    const finalText = truncate(readString(payload, "finalText") ?? readString(payload, "content"), 65_536);
    const completed = { messageId, messagePartId, kind, role: "assistant", status: "completed", ...(finalText === undefined ? {} : { finalText }), renderHint: readString(payload, "renderHint") ?? "markdown" };
    delete state.activeMessageId;
    state.partIds.clear();
    return completed;
  }
  if (type === "message.part.started") return { messageId, messagePartId, kind, role: "assistant", renderHint: readString(payload, "renderHint") ?? (kind === "text" ? "markdown" : "plain_streaming") };
  return undefined;
}

function publicMessageCorrelation(event: RunTraceEvent, state: PublicMessageProjectionState, kind: "text" | "thinking", contentIndex: number): { readonly messageId: string; readonly messagePartId: string } {
  const messageId = state.activeMessageId ?? `message_${event.runId}_${event.sequence}`;
  state.activeMessageId = messageId;
  const key = `${kind}:${contentIndex}`;
  const messagePartId = state.partIds.get(key) ?? `${messageId}_${kind}_${contentIndex}`;
  state.partIds.set(key, messagePartId);
  return { messageId, messagePartId };
}

function firstContentIndex(content: readonly unknown[], type: string): number {
  const found = content.findIndex((part) => isJsonObject(part) && readString(part, "type") === type);
  return found < 0 ? 0 : found;
}

function workspaceOperationTracePayload(operation: WorkspaceFileOperation): JsonObject {
  const workspaceOperationId = operation.id;
  const diffId = operation.diffRef === undefined ? undefined : operation.diffRef.startsWith("diff_") ? operation.diffRef : `diff_${operation.toolCallId}`;
  const basePayload: JsonObject = {
    workspaceOperationId,
    toolCallId: operation.toolCallId,
    operation: operation.operation === "artifact" ? "artifact_create" : operation.operation,
    ...(operation.path === undefined || operation.operation === "shell" ? {} : { path: operation.path }),
    status: operation.decision === "allow" ? (operation.operation === "patch" ? "applied" : "recorded") : "failed",
    reason: operation.reason,
    ...(diffId === undefined ? {} : { diffId, diffRef: { diffId } })
  };
  return basePayload;
}

function publicTracePayload(event: RunTraceEvent): JsonObject {
  const payload: Record<string, unknown> = { eventRef: event.id };
  if (event.type === "run.failed") return { ...payload, ...publicRunFailurePayload(event.payload) } as JsonObject;
  if (event.type.startsWith("pi.message_")) {
    const assistantEvent = readJsonObject(event.payload, "assistantMessageEvent");
    const message = readJsonObject(event.payload, "message");
    const runtimeEventType = readString(event.payload, "type");
    const messageEventType = readString(assistantEvent, "type");
    const role = readString(message, "role");
    if (runtimeEventType !== undefined) payload.runtimeEventType = runtimeEventType;
    if (messageEventType !== undefined) payload.messageEventType = messageEventType;
    if (role !== undefined) payload.role = role;
    return payload as JsonObject;
  }
  for (const key of ["messageId", "messagePartId", "toolCallId", "permissionDecisionId", "confirmationId", "workspaceOperationId", "diffId", "artifactId", "proposalId", "runProviderSurfaceId", "runPermissionBoundaryId", "status", "decision", "operation", "phase", "kind", "code", "path"] as const) {
    const value = event.payload[key];
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value === null) payload[key] = value;
  }
  return payload as JsonObject;
}

function publicRunFailurePayload(payload: JsonObject): JsonObject {
  const message = sanitizePublicFailureMessage(readString(payload, "message") ?? readString(payload, "reason") ?? "Run failed.");
  const code = safeFailureIdentifier(readString(payload, "code")) ?? "runtime_failed";
  const category = safeFailureIdentifier(readString(payload, "category")) ?? "runtime";
  const providerCode = safeFailureIdentifier(readString(payload, "providerCode"));
  const upstreamStatus = readNumber(payload, "upstreamStatus");
  return {
    code,
    category,
    message,
    reason: message,
    retryable: payload.retryable === true,
    ...(upstreamStatus === undefined || upstreamStatus < 100 || upstreamStatus > 599 ? {} : { upstreamStatus }),
    ...(providerCode === undefined ? {} : { providerCode })
  };
}

function sanitizePublicFailureMessage(value: string): string {
  return value
    .replace(/authorization\s*[:=]\s*bearer\s+[^\s,;]+/giu, "Authorization: Bearer [redacted]")
    .replace(/https?:\/\/[^\s]+/giu, "[provider-url-redacted]")
    .replace(/(["']?(?:api[_-]?key|token|secret|password)["']?\s*[:=]\s*)["']?[^\s,"'}]+["']?/giu, "$1[redacted]")
    .slice(0, 512);
}

function safeFailureIdentifier(value: string | undefined): string | undefined {
  return value !== undefined && /^[A-Za-z0-9_.-]{1,64}$/u.test(value) ? value : undefined;
}

function pickJsonFields(value: JsonObject, fields: readonly string[]): JsonObject {
  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    const found = value[field];
    if (found !== undefined) picked[field] = found;
  }
  return picked as JsonObject;
}

function sanitizeJsonObject(value: JsonObject): JsonObject {
  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (publicForbiddenKey(key)) continue;
    sanitized[key] = sensitiveKey(key) ? "[redacted]" : sanitizeJsonValue(entry);
  }
  return sanitized as JsonObject;
}

function workspaceDiffSnapshotSummary(snapshot: WorkspaceDiffSnapshot): JsonObject {
  return {
    diffId: snapshot.diffId,
    toolCallId: snapshot.toolCallId,
    workspaceOperationId: snapshot.workspaceOperationId,
    operation: snapshot.operation,
    changedFiles: snapshot.files.map((file) => ({
      path: file.path,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      contentAvailability: file.contentAvailability,
      redacted: file.redacted,
      binary: file.binary,
      truncated: file.truncated,
      beforeHash: file.beforeHash ?? null,
      afterHash: file.afterHash ?? null,
      ...(file.unavailableReason === undefined ? {} : { unavailableReason: file.unavailableReason })
    })),
    additions: snapshot.additions,
    deletions: snapshot.deletions,
    contentAvailable: snapshot.contentAvailable,
    snapshotHash: snapshot.patchHash,
    diffSummary: `${snapshot.files.length} file(s) changed, +${snapshot.additions}/-${snapshot.deletions}`,
    createdAt: snapshot.createdAt
  };
}

function buildToolCallPublicView(input: { readonly mode: ToolProjectionMode; readonly toolCallId: string; readonly toolName?: string; readonly toolDefinition?: ToolDefinition; readonly status: ToolCallPublicView["status"]; readonly input?: JsonObject; readonly output?: JsonObject; readonly reason?: string; readonly durationMs?: number; readonly failure?: ToolFailure; readonly sensitiveValues: readonly string[] }): ToolCallPublicView {
  const metadata = toolUiMetadata(input.toolName, input.toolDefinition);
  const target = input.mode === "product" && input.toolName === "shell.exec" ? undefined : toolTarget(input.input, input.output, metadata.targetFields);
  const inputPreview = buildInputPreview(input.mode, input.toolName, input.input, input.sensitiveValues);
  const outputPreview = buildOutputPreview(input.mode, input.toolName, input.output, input.reason, input.sensitiveValues);
  const diffPath = readString(input.output, "diffRef");
  const artifactId = readString(input.output, "artifactId");
  const actions = toolActions({ toolCallId: input.toolCallId, ...(target === undefined ? {} : { target }), inspectorKind: metadata.inspectorKind, ...(diffPath === undefined ? {} : { diffPath }), ...(artifactId === undefined ? {} : { artifactId }) });
  return {
    toolCallId: input.toolCallId,
    ...(input.mode !== "direct" || input.toolName === undefined ? {} : { toolName: input.toolName }),
    displayName: metadata.displayName,
    title: target === undefined ? metadata.displayName : `${metadata.displayName} · ${target}`,
    summary: summarizeTool(input.toolName, metadata.displayName, target, input.status),
    ...(target === undefined ? {} : { target }),
    status: input.status,
    effect: toolEffect(input.toolDefinition),
    riskLevel: input.toolDefinition?.riskLevel ?? "low",
    ...(input.durationMs === undefined ? {} : { durationMs: input.durationMs }),
    ...(inputPreview === undefined ? {} : { inputPreview }),
    ...(outputPreview === undefined ? {} : { outputPreview }),
    ...(target === undefined || metadata.inspectorKind !== "file" ? {} : { relatedFiles: [{ path: target }] }),
    ...(diffPath === undefined ? {} : { diffRef: { diffId: `diff_${input.toolCallId}`, path: diffPath } }),
    ...(artifactId === undefined ? {} : { artifactRef: { artifactId, ...(readString(input.output, "path") === undefined ? {} : { path: readString(input.output, "path") }), ...(readString(input.output, "title") === undefined ? {} : { title: readString(input.output, "title") }) } }),
    ...(actions === undefined ? {} : { actions }),
    ...(input.failure === undefined ? {} : { failure: input.failure })
  };
}

function toolUiMetadata(toolName: string | undefined, toolDefinition: ToolDefinition | undefined): { readonly displayName: string; readonly targetFields: readonly string[]; readonly inspectorKind: "file" | "diff" | "terminal" | "artifact" | "json" | "none" } {
  const builtin = builtinToolUiMetadata[toolName ?? ""];
  return {
    displayName: toolDefinition?.ui?.displayName ?? builtin?.displayName ?? fallbackToolDisplayName(toolName),
    targetFields: (toolDefinition?.ui?.targetFields ?? builtin?.targetFields ?? ["path"]).filter((field) => field === "path" || field === "cwd" || field === "title"),
    inspectorKind: toolDefinition?.ui?.inspectorKind ?? builtin?.inspectorKind ?? "json"
  };
}

const builtinToolUiMetadata: Record<string, { readonly displayName: string; readonly targetFields: readonly string[]; readonly inspectorKind: "file" | "diff" | "terminal" | "artifact" | "json" | "none" }> = {
  "workspace.read": { displayName: "Read file", targetFields: ["path"], inspectorKind: "file" },
  "workspace.search": { displayName: "Search project", targetFields: ["path"], inspectorKind: "json" },
  "workspace.glob": { displayName: "Find files", targetFields: ["path"], inspectorKind: "json" },
  "workspace.artifact.create": { displayName: "Create artifact", targetFields: ["title", "path"], inspectorKind: "artifact" },
  "workspace.patch": { displayName: "Prepare file change", targetFields: ["path"], inspectorKind: "diff" },
  "workspace.diff": { displayName: "Generate diff", targetFields: ["path"], inspectorKind: "diff" },
  "shell.exec": { displayName: "Run command", targetFields: ["cwd"], inspectorKind: "terminal" }
};

function buildInputPreview(mode: ToolProjectionMode, toolName: string | undefined, input: JsonObject | undefined, sensitiveValues: readonly string[]): ToolPreview | undefined {
  if (input === undefined) return undefined;
  if (toolName === "shell.exec") {
    if (mode === "product") return undefined;
    const command = terminalPreview(readString(input, "command"), sensitiveValues, 2_048, 8);
    const cwd = terminalPreview(readString(input, "cwd"), sensitiveValues, 1_024, 1);
    if (command === undefined && cwd === undefined) return undefined;
    return {
      kind: "terminal",
      label: "Command",
      ...(command === undefined ? {} : { content: command.content }),
      ...(cwd === undefined ? {} : { path: cwd.content }),
      truncated: Boolean(command?.truncated || cwd?.truncated)
    };
  }
  if (toolName === "workspace.patch") return { kind: "diff", label: "Patch content redacted", ...(readString(input, "path") === undefined ? {} : { path: readString(input, "path") }), truncated: readString(input, "patchText") !== undefined };
  const path = readString(input, "path");
  return { kind: path === undefined ? "json_summary" : "file", ...(path === undefined ? {} : { path }), summaryItems: previewSummaryItems(input, 6) };
}

function buildOutputPreview(mode: ToolProjectionMode, toolName: string | undefined, output: JsonObject | undefined, reason: string | undefined, sensitiveValues: readonly string[]): ToolPreview | undefined {
  if (output === undefined) return reason === undefined ? undefined : { kind: "text", label: "Failure details redacted" };
  if (toolName === "shell.exec") {
    if (mode === "product") return undefined;
    const stdout = terminalPreview(readString(output, "stdout"), sensitiveValues, 4_096, 40);
    const stderr = terminalPreview(readString(output, "stderr"), sensitiveValues, 4_096, 40);
    const exitCode = readNumber(output, "exitCode");
    return {
      kind: "terminal",
      label: exitCode === undefined ? "Command output" : `Exit ${exitCode}`,
      ...(stdout === undefined ? {} : { stdoutPreview: stdout.content }),
      ...(stderr === undefined ? {} : { stderrPreview: stderr.content }),
      ...(exitCode === undefined ? {} : { exitCode }),
      truncated: Boolean(readBoolean(output, "truncated") || stdout?.truncated || stderr?.truncated)
    };
  }
  if (toolName === "workspace.read") return { kind: "file", ...(readString(output, "path") === undefined ? {} : { path: readString(output, "path") }), label: "File content redacted", truncated: readBoolean(output, "truncated") ?? readString(output, "content") !== undefined };
  if (toolName === "workspace.patch" || toolName === "workspace.diff") return { kind: "diff", ...(Array.isArray(output.changedFiles) ? { content: `${output.changedFiles.length} file(s) changed` } : {}), ...(readString(output, "diffRef") === undefined ? {} : { path: readString(output, "diffRef") }) };
  if (toolName === "workspace.artifact.create") return { kind: "file", ...(readString(output, "title") === undefined ? {} : { label: readString(output, "title") }), ...(readString(output, "path") === undefined ? {} : { path: readString(output, "path") }) };
  return { kind: "json_summary", summaryItems: previewSummaryItems(output, 8) };
}

function previewSummaryItems(value: JsonObject, limit: number): readonly { readonly label: string; readonly value: string }[] {
  return Object.entries(value).filter(([label]) => !sensitiveKey(label) && !publicForbiddenKey(label)).slice(0, limit).map(([label, entry]) => ({ label, value: previewShape(entry) }));
}

function toolTarget(input: JsonObject | undefined, output: JsonObject | undefined, targetFields: readonly string[]): string | undefined {
  for (const field of targetFields) {
    const found = readString(input, field) ?? readString(output, field);
    if (found !== undefined && found.length > 0) return found;
  }
  return undefined;
}

function summarizeTool(toolName: string | undefined, displayName: string, target: string | undefined, status: ToolCallPublicView["status"]): string {
  if (status === "denied") return target === undefined ? `${displayName} denied` : `${displayName} denied for ${target}`;
  if (status === "failed") return target === undefined ? `${displayName} failed` : `${displayName} failed for ${target}`;
  return target === undefined ? displayName : `${displayName} ${target}`;
}

function toolEffect(toolDefinition: ToolDefinition | undefined): ToolEffect {
  return toolDefinition?.effect ?? "external";
}

function toolActions(input: { readonly toolCallId: string; readonly target?: string; readonly inspectorKind: "file" | "diff" | "terminal" | "artifact" | "json" | "none"; readonly diffPath?: string; readonly artifactId?: string }): ToolCallPublicView["actions"] {
  const actions: Array<NonNullable<ToolCallPublicView["actions"]>[number]> = [];
  if (input.inspectorKind === "file" && input.target !== undefined) actions.push({ type: "open_file", file: { path: input.target } });
  if (input.diffPath !== undefined) actions.push({ type: "review_diff", diff: { diffId: `diff_${input.toolCallId}`, path: input.diffPath } });
  if (input.artifactId !== undefined) actions.push({ type: "open_artifact", artifact: { artifactId: input.artifactId, path: input.target } });
  return actions.length === 0 ? undefined : actions;
}

function fallbackToolDisplayName(toolName: string | undefined): string {
  if (toolName === undefined) return "Use tool";
  return toolName.split(/[._-]+/).filter((part) => part.length > 0).map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`).join(" ");
}

function sanitizeJsonValue(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonValue(item));
  if (typeof value === "object") return sanitizeJsonObject(value as JsonObject);
  return String(value);
}

function readString(value: unknown, key: string): string | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return typeof found === "string" ? found : undefined;
}

function readNumber(value: unknown, key: string): number | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return typeof found === "number" ? found : undefined;
}

function readBoolean(value: unknown, key: string): boolean | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return typeof found === "boolean" ? found : undefined;
}

function readJsonObject(value: unknown, key: string): JsonObject | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return isJsonObject(found) ? found as JsonObject : undefined;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function truncate(value: string | undefined, maxChars: number): string | undefined {
  if (value === undefined) return undefined;
  return value.length > maxChars ? `${value.slice(0, maxChars)}…` : value;
}

function isTruncated(value: string | undefined, maxChars: number): boolean | undefined {
  return value === undefined ? undefined : value.length > maxChars;
}

function previewShape(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return `${value.length} char(s)`;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return `${value.length} item(s)`;
  if (typeof value === "object") return "object";
  return "value";
}

function toolCallDurationMs(events: readonly RunTraceEvent[], toolCallId: string): number | undefined {
  const relevant = events.filter((event) => readString(event.payload, "toolCallId") === toolCallId);
  const started = relevant.find((event) => event.type === "tool.call.started");
  const terminal = relevant.findLast((event) => event.type === "tool.call.completed" || event.type === "tool.call.failed" || event.type === "tool.call.denied");
  return started === undefined || terminal === undefined ? undefined : elapsedMs(started.timestamp, terminal.timestamp);
}

function toolCallFailure(events: readonly RunTraceEvent[], toolCallId: string): ToolFailure | undefined {
  const terminal = events.findLast((event) => readString(event.payload, "toolCallId") === toolCallId && (event.type === "tool.call.failed" || event.type === "tool.call.denied"));
  return terminal === undefined ? undefined : readToolFailure(terminal.payload);
}

function readToolFailure(payload: JsonObject): ToolFailure | undefined {
  const value = readJsonObject(payload, "failure");
  const category = readString(value, "category");
  const code = safeFailureIdentifier(readString(value, "code"));
  const reason = truncate(readString(value, "reason"), 256);
  const recoveryAction = readString(value, "recoveryAction");
  const inputFingerprint = readString(value, "inputFingerprint");
  if (!isToolFailureCategory(category) || code === undefined || reason === undefined || !isToolFailureRecoveryAction(recoveryAction)) return undefined;
  return { category, code, reason, recoveryAction, retryable: readBoolean(value, "retryable") === true, ...(inputFingerprint === undefined ? {} : { inputFingerprint }) };
}

function isToolFailureCategory(value: string | undefined): value is ToolFailure["category"] {
  return value === "schema_input" || value === "patch_parse" || value === "path_guard" || value === "policy" || value === "workspace_view" || value === "provider" || value === "internal";
}

function isToolFailureRecoveryAction(value: string | undefined): value is ToolFailure["recoveryAction"] {
  return value === "revise_input" || value === "request_permission" || value === "inspect_workspace" || value === "retry" || value === "contact_operator" || value === "stop";
}

function elapsedMs(startedAt: string, endedAt: string): number | undefined {
  const started = Date.parse(startedAt);
  const ended = Date.parse(endedAt);
  return Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, ended - started) : undefined;
}

function collectSensitiveValues(value: JsonObject | undefined, toolDefinition: ToolDefinition | undefined): readonly string[] {
  if (value === undefined) return [];
  const configuredFields = new Set((toolDefinition?.audit?.redactFields ?? []).map((field) => field.split(".").at(-1)?.toLowerCase()).filter((field): field is string => field !== undefined));
  const found = new Set<string>();
  const visit = (entry: unknown, key?: string): void => {
    if (typeof entry === "string") {
      if (key !== undefined && key.toLowerCase() !== "command" && (sensitiveKey(key) || configuredFields.has(key.toLowerCase()))) addSensitiveValue(found, entry);
      return;
    }
    if (Array.isArray(entry)) {
      for (const item of entry) visit(item, key);
      return;
    }
    if (!isJsonObject(entry)) return;
    for (const [childKey, child] of Object.entries(entry)) visit(child, childKey);
  };
  visit(value);
  const command = readString(value, "command");
  if (command !== undefined) {
    for (const match of command.matchAll(/(?:^|\s)(?:--?)?(?:api[-_]?key|token|password|passwd|secret)(?:\s+|=)(?:"([^"]+)"|'([^']+)'|([^\s]+))/giu)) {
      addSensitiveValue(found, match[1] ?? match[2] ?? match[3] ?? "");
    }
  }
  return [...found];
}

function addSensitiveValue(target: Set<string>, value: string): void {
  const normalized = value.trim().replace(/^['"]|['"]$/gu, "");
  if (normalized.length >= 4 && normalized !== "[redacted]") target.add(normalized);
}

function mergeSensitiveValues(left: readonly string[], right: readonly string[]): readonly string[] {
  return [...new Set([...left, ...right])];
}

function terminalPreview(value: string | undefined, sensitiveValues: readonly string[], maxBytes: number, maxLines: number): { readonly content: string; readonly truncated: boolean } | undefined {
  if (value === undefined) return undefined;
  let content = value
    .replace(/\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*(?:\u0007|\u001B\\))/gu, "")
    .replace(/\r\n?/gu, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, "");
  for (const secret of sensitiveValues) content = content.replace(new RegExp(escapeRegExp(secret), "gu"), "[redacted]");
  content = content
    .replace(/((?:api[-_]?key|token|password|passwd|secret)\s*(?:=|:)\s*)(?:"[^"]*"|'[^']*'|[^\s]+)/giu, "$1[redacted]")
    .replace(/((?:--?)(?:api[-_]?key|token|password|passwd|secret)(?:=|\s+))(?:"[^"]*"|'[^']*'|[^\s]+)/giu, "$1[redacted]")
    .replace(/\bWAGGLE_SECRET_MARKER_[A-Za-z0-9_-]+\b/gu, "[redacted]")
    .replace(/\b(?:sk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{8,}\b/gu, "[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu, "[redacted]");
  let truncated = false;
  const lines = content.split("\n");
  if (lines.length > maxLines) {
    content = lines.slice(0, maxLines).join("\n");
    truncated = true;
  }
  const bytes = Buffer.from(content, "utf8");
  if (bytes.length > maxBytes) {
    content = bytes.subarray(0, maxBytes).toString("utf8");
    truncated = true;
  }
  return { content, truncated };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function sensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return normalized.includes("secret") || normalized.includes("token") || normalized.includes("password") || normalized.includes("apikey") || normalized === "api_key";
}

function publicForbiddenKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[_-]/gu, "");
  return normalized === "message" || normalized === "partial" || normalized === "arguments" || normalized === "args" || normalized === "patchtext" || normalized === "command" || normalized === "commandpreview" || normalized === "env" || normalized === "environment" || normalized === "input" || normalized === "output" || normalized === "providerresponse" || normalized.startsWith("raw");
}

function confirmationPayload(confirmation: ConfirmationResult): JsonObject {
  return {
    confirmationId: confirmation.proposalId,
    proposalId: confirmation.proposalId,
    decision: confirmation.decision,
    confirmedBy: confirmation.confirmedBy,
    ...(confirmation.productExecution === undefined ? {} : { productExecution: { status: confirmation.productExecution.status, businessEffectIds: [...confirmation.productExecution.businessEffectIds] } }),
    ...(confirmation.metadata === undefined ? {} : { metadata: confirmation.metadata })
  };
}
