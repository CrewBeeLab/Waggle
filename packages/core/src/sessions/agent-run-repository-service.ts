import { createHash, randomUUID } from "node:crypto";
import type { AgentDefinition, AgentPackageManifest, AgentRunRecord, AgentSessionRecord, JsonObject, ModelSelection, PackageRef, RunModelRequest, RunPermissionBoundary, RunProviderRequest, RunStatus, RunTraceEvent } from "@crewbeelab/waggle-protocol";
import { scheduleDurableCallbackEvent } from "../events/durable-callbacks.js";
import type { ModelCredentialSecretStore } from "../models/model-credential-store.js";
import { RunModelResolverService } from "../models/run-model-resolver-service.js";
import { compileRunPermissionBoundary, defaultRunPermissionBoundaryTtlSeconds } from "../permissions/run-permission-boundary.js";
import { ProviderResolverService } from "../product-integration/provider-resolver-service.js";
import type { AuditRecord, IdempotencyKeyRecord, RunPermissionBoundaryStorageRecord, RunQueueRecord, WaggleRepositories } from "../storage/repositories.js";
import { AgentPackageNotFoundError, AgentPackageVersionMismatchError, AgentResolutionError, AgentRunAlreadyTerminalError, AgentRunNotFoundError, AgentSessionArchivedError, AgentSessionNotFoundError, IdempotencyConflictError, ProductIntegrationDisabledError } from "./agent-run-errors.js";

export interface CreateAgentRunInput {
  readonly id?: string;
  readonly sessionId: string;
  readonly projectId?: string;
  readonly productId?: string;
  readonly workspaceId?: string;
  readonly actorUserId?: string;
  readonly inputRef?: string;
  readonly input?: JsonObject;
  readonly contextPatch?: JsonObject;
  readonly providerRequest?: RunProviderRequest;
  readonly model?: ModelSelection;
  readonly modelRequest?: RunModelRequest;
  readonly requestedAgentPackageId?: string;
  readonly requestedAgentId?: string;
  readonly resolvedAgentPackageSource?: NonNullable<AgentRunRecord["resolvedAgentPackageSource"]>;
  readonly resolvedAgentId?: string;
  readonly resolvedAgentSource?: NonNullable<AgentRunRecord["resolvedAgentSource"]>;
  readonly idempotencyKey?: string;
  readonly workerId?: string;
  readonly workspaceViewId?: string;
}

export class AgentRunRepositoryService {
  private readonly inFlightIdempotentCreates = new Map<string, { readonly requestHash: string; readonly promise: Promise<AgentRunRecord> }>();

  constructor(private readonly repositories: Pick<WaggleRepositories, "projects" | "projectCapabilityBindings" | "productIntegrations" | "providerAvailability" | "providerInstallations" | "sessionProviderProfiles" | "runProviderSurfaces" | "runModelSurfaces" | "modelConnections" | "modelCredentials" | "toolDefinitions" | "agentSessions" | "agentRuns" | "agentPackages" | "runPermissionBoundaries" | "traceEvents" | "auditRecords" | "idempotencyKeys" | "runQueue" | "outboxEvents" | "callbackDeliveries">, private readonly now: () => string = () => new Date().toISOString(), private readonly options: { readonly defaultModel?: ModelSelection; readonly modelSecretStore?: ModelCredentialSecretStore } = {}) {}

  async create(input: CreateAgentRunInput): Promise<AgentRunRecord> {
    if (input.idempotencyKey === undefined) return this.createOnce(input);
    const lockKey = createRunIdempotencyRecordId(input.sessionId, input.idempotencyKey);
    const requestHash = stableHash(createIdempotencyComparableRequest(input));
    const inFlight = this.inFlightIdempotentCreates.get(lockKey);
    if (inFlight !== undefined) {
      if (inFlight.requestHash !== requestHash) throw new IdempotencyConflictError("create_run", input.idempotencyKey);
      return inFlight.promise;
    }
    const promise = this.createOnce(input).finally(() => {
      if (this.inFlightIdempotentCreates.get(lockKey)?.promise === promise) this.inFlightIdempotentCreates.delete(lockKey);
    });
    this.inFlightIdempotentCreates.set(lockKey, { requestHash, promise });
    return promise;
  }

  private async createOnce(input: CreateAgentRunInput): Promise<AgentRunRecord> {
    const idempotency = await this.resolveIdempotentCreate(input);
    if (idempotency !== undefined) {
      return idempotency;
    }

    const session = await this.repositories.agentSessions.get(input.sessionId);
    if (session === undefined) {
      throw new AgentSessionNotFoundError(input.sessionId);
    }
    if (isArchivedSessionStatus(session.status)) {
      throw new AgentSessionArchivedError(session.id);
    }

    const runId = input.id ?? `run_${randomUUID()}`;
    const packageRef = session.packageRef;
    if (input.requestedAgentPackageId !== undefined && input.requestedAgentPackageId !== packageRef.id) {
      throw new AgentResolutionError("agent_package_mismatch", { sessionId: session.id, requestedAgentPackageId: input.requestedAgentPackageId, sessionAgentPackageId: packageRef.id });
    }
    const manifest = await this.loadPackageManifest(packageRef);
    const timestamp = this.now();
    const agentResolution = resolveSessionRunAgent(manifest, input, session.metadata);
    const rootAgentId = agentResolution.agent.agentId;
    const rootAgent = agentResolution.agent;
    const resolvedAgentSource = input.resolvedAgentSource ?? agentResolution.resolvedAgentSource;
    const resolvedAgentPackageSource = input.resolvedAgentPackageSource ?? (input.requestedAgentPackageId === undefined ? readSessionResolvedAgentPackageSource(session.metadata) ?? "session_binding" : "request");
    const productId = input.productId ?? session.productId;
    const projectId = input.projectId ?? session.projectId;
    await this.assertProductIntegrationCanCreateRun(productId);
    const workspaceId = input.workspaceId ?? session.workspaceId;
    const actorUserId = input.actorUserId ?? session.actorUserId;
    const project = projectId === undefined ? undefined : await this.repositories.projects.get(projectId);
    if (projectId !== undefined && project === undefined) {
      throw new Error(`project_not_found:${projectId}`);
    }
    const capabilityBindings = projectId === undefined ? [] : (await this.repositories.projectCapabilityBindings.list()).filter((binding) => binding.projectId === projectId && binding.status === "active");
    if (projectId !== undefined) assertRequiredCapabilitiesAvailable(manifest, capabilityBindings.flatMap((binding) => binding.capabilities));
    const providerResolution = await new ProviderResolverService(this.repositories, this.now).resolveRunProviderSurface({
      ...(project === undefined ? {} : { project }),
      session,
      runId,
      actorRef: actorUserId,
      manifest,
      ...(rootAgent === undefined ? {} : { rootAgent }),
      ...(input.providerRequest === undefined ? {} : { runProviderRequest: input.providerRequest })
    });
    const modelResolution = await new RunModelResolverService(this.repositories, this.options.modelSecretStore, this.now).resolve({
      runId,
      ...(projectId === undefined ? {} : { projectId }),
      sessionId: session.id,
      actorRef: actorUserId,
      manifest,
      defaultModel: this.options.defaultModel ?? { providerId: "local_faux", model: "local-deterministic-runtime" },
      ...(input.model === undefined ? {} : { legacyModel: input.model }),
      ...(input.modelRequest === undefined ? {} : { runModelRequest: input.modelRequest }),
      now: timestamp
    });
    const boundary = compileRunPermissionBoundary({
      runId,
      sessionId: session.id,
      packageId: packageRef.id,
      productId,
      workspaceId,
      actorUserId,
      manifest,
      packageVersion: packageRef.version,
      environmentRef: session.environmentId,
      askTools: askToolsForManifest(manifest),
      confirmationRules: confirmationRulesForManifest(manifest),
      providerRules: providerResolution.providerRules,
      modelRules: modelResolution.modelRules,
      sandboxRules: sandboxRulesForManifest(manifest),
      rootAgentId,
      allowedAgentIds: allowedAgentIdsForManifest(manifest, rootAgentId),
      agentRules: agentRulesForManifest(manifest),
      agentGraphHash: stableHash(manifest.agents),
      policyHash: stableHash({ packagePolicy: manifest.policy, packageModel: manifest.model ?? {}, modelRules: modelResolution.modelRules, capabilityBindingRefs: capabilityBindings.map((binding) => ({ id: binding.id, providerId: binding.providerId, capabilities: binding.capabilities })) }),
      ttlSeconds: validRunDurationSeconds(project?.policy.maxRunDurationSeconds) ?? defaultRunPermissionBoundaryTtlSeconds,
      compiledAt: timestamp
    });
    const record: AgentRunRecord = {
      id: runId,
      sessionId: session.id,
      ...(projectId === undefined ? {} : { projectId }),
      productId,
      workspaceId,
      actorUserId,
      packageRef,
      ...(input.requestedAgentPackageId === undefined ? {} : { requestedAgentPackageId: input.requestedAgentPackageId }),
      ...(input.requestedAgentId === undefined ? {} : { requestedAgentId: input.requestedAgentId }),
      resolvedAgentPackageSource,
      resolvedAgentId: rootAgentId,
      resolvedAgentSource,
      status: "worker_scheduled",
      inputRef: input.inputRef ?? `input_ref_${runId}`,
      model: modelResolution.modelSelection,
      runModelSurfaceId: modelResolution.surface.id,
      runPermissionBoundaryId: boundary.boundaryId,
      ...(input.workspaceViewId === undefined ? {} : { workspaceViewId: input.workspaceViewId }),
      environmentId: session.environmentId,
      createdAt: timestamp,
      updatedAt: timestamp,
      metadata: {
        contextPacked: true,
        scheduler: {
          queueId: `run_queue_${runId}`,
          workerProfile: workerProfileForManifest(manifest),
          reason: "s4_scheduling_ready_without_worker_execution"
        },
        ...(input.input === undefined ? {} : { input: input.input }),
        ...(input.contextPatch === undefined ? {} : { contextPatch: input.contextPatch }),
        ...(input.providerRequest === undefined ? {} : { providerRequest: input.providerRequest }),
        agentResolution: {
          ...(input.requestedAgentPackageId === undefined ? {} : { requestedAgentPackageId: input.requestedAgentPackageId }),
          ...(input.requestedAgentId === undefined ? {} : { requestedAgentId: input.requestedAgentId }),
          resolvedAgentPackageId: packageRef.id,
          resolvedAgentPackageVersion: packageRef.version,
          resolvedAgentPackageSource,
          resolvedAgentId: rootAgentId,
          resolvedAgentSource,
          packageHash: stableHash(manifest),
          agentGraphHash: stableHash(manifest.agents),
          resolvedAgentHash: stableHash(manifest.agents.find((agent) => agent.agentId === rootAgentId) ?? {})
        },
        runProviderSurfaceId: providerResolution.runProviderSurface.id,
        runModelSurfaceId: modelResolution.surface.id,
        modelSelection: sanitizeModelSelectionForMetadata(modelResolution.modelSelection),
        modelSurface: sanitizeRunModelSurfaceForMetadata(modelResolution.surface),
        ...(input.modelRequest === undefined ? {} : { modelRequest: sanitizeRunModelRequestForMetadata(input.modelRequest) })
      },
      ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
      ...(input.workerId === undefined ? {} : { workerId: input.workerId })
    };

    await this.repositories.runPermissionBoundaries.create(toRunPermissionBoundaryStorageRecord({ boundary, manifest }));
    await this.repositories.agentRuns.create(record);
    await Promise.all([
      this.persistRunCreationEvidence({ record, manifest, policyHash: boundary.policyHash, timestamp }),
      this.persistIdempotencyCompletion(input, record, timestamp),
      this.persistAcceptedUserMessage(session, record, timestamp)
    ]);
    // Publishing the queue record is the durable handoff to execution. Keep it last so a worker
    // cannot claim the Run while its creation evidence or accepted user message is still incomplete.
    await this.repositories.runQueue.create(createRunQueueRecord({ record, manifest, timestamp }));
    return record;
  }

  async get(runId: string): Promise<AgentRunRecord | undefined> {
    return this.repositories.agentRuns.get(runId);
  }

  async cancel(runId: string, reason = "cancelled_by_request"): Promise<AgentRunRecord> {
    return (await this.transitionToTerminalStatus(runId, "cancelled", { code: "run_cancelled", category: "cancelled", reason: sanitizeFailureReason(reason), retryable: false }, "run.cancelled"))!;
  }

  async expire(runId: string, reason = "run_timeout_expired"): Promise<AgentRunRecord> {
    return (await this.transitionToTerminalStatus(runId, "expired", { code: "run_expired", category: "expired", reason: sanitizeFailureReason(reason), retryable: true }, "run.expired"))!;
  }

  async expireIfScheduled(runId: string, reason = "run_execute_intent_expired"): Promise<AgentRunRecord | undefined> {
    return this.transitionToTerminalStatus(runId, "expired", { code: "run_expired", category: "expired", reason: sanitizeFailureReason(reason), retryable: true }, "run.expired", ["worker_scheduled"], true);
  }

  async fail(runId: string, reason = "run_failed", retryable = false): Promise<AgentRunRecord> {
    return (await this.transitionToTerminalStatus(runId, "failed", { code: "run_failed", category: "runtime", reason: sanitizeFailureReason(reason), retryable }, "run.failed"))!;
  }

  private async transitionToTerminalStatus(runId: string, status: Extract<RunStatus, "cancelled" | "expired" | "failed">, failure: NonNullable<AgentRunRecord["failure"]>, eventType: string, fromStatuses?: readonly RunStatus[], tolerateLostRace = false): Promise<AgentRunRecord | undefined> {
    const record = await this.get(runId);
    if (record === undefined) {
      throw new AgentRunNotFoundError(runId);
    }
    if (isTerminalStatus(record.status)) {
      throw new AgentRunAlreadyTerminalError(runId, record.status);
    }
    const timestamp = this.now();
    const desired: AgentRunRecord = { ...record, status, failure, completedAt: timestamp, updatedAt: timestamp };
    const transition = await this.repositories.agentRuns.transitionToTerminal(desired, fromStatuses);
    if (transition.record === undefined) throw new AgentRunNotFoundError(runId);
    if (!transition.transitioned) {
      if (tolerateLostRace) return undefined;
      throw new AgentRunAlreadyTerminalError(runId, transition.record.status);
    }
    const updated = transition.record;
    await this.repositories.traceEvents.append({ runId, type: eventType, actor: "system", timestamp, payload: { code: failure.code, category: failure.category, reason: failure.reason, message: failure.reason, retryable: failure.retryable, ...(failure.upstreamStatus === undefined ? {} : { upstreamStatus: failure.upstreamStatus }), ...(failure.providerCode === undefined ? {} : { providerCode: failure.providerCode }) }, redactionLevel: "partial" });
    await this.repositories.auditRecords.create({
      id: `audit_${runId}_${status}`,
      runId,
      actor: "control_plane",
      action: `run.${status}`,
      subject: { runId, status },
      details: { reason: failure.reason, retryable: failure.retryable, sanitized: true },
      createdAt: timestamp
    });
    await this.updateRunQueueStatus(updated, status, timestamp);
    await scheduleDurableCallbackEvent(this.repositories, {
      aggregateType: "run",
      aggregateId: runId,
      productId: record.productId,
      runId,
      eventType,
      payload: {
        runId,
        sessionId: record.sessionId,
        status,
        failure: { ...failure }
      },
      now: timestamp
    });
    return updated;
  }

  private async resolveIdempotentCreate(input: CreateAgentRunInput): Promise<AgentRunRecord | undefined> {
    if (input.idempotencyKey === undefined) {
      return undefined;
    }
    const id = createRunIdempotencyRecordId(input.sessionId, input.idempotencyKey);
    const existing = await this.repositories.idempotencyKeys.get(id);
    if (existing === undefined) {
      return undefined;
    }
    const requestHash = stableHash(createIdempotencyComparableRequest(input));
    if (existing.requestHash !== requestHash) {
      throw new IdempotencyConflictError("create_run", input.idempotencyKey);
    }
    return existing.resultRef === undefined ? undefined : this.repositories.agentRuns.get(existing.resultRef);
  }

  private async persistIdempotencyCompletion(input: CreateAgentRunInput, record: AgentRunRecord, timestamp: string): Promise<void> {
    if (input.idempotencyKey === undefined) {
      return;
    }
    const idempotencyRecord: IdempotencyKeyRecord = {
      id: createRunIdempotencyRecordId(input.sessionId, input.idempotencyKey),
      scope: "create_run",
      key: input.idempotencyKey,
      requestHash: stableHash(createIdempotencyComparableRequest(input)),
      status: "completed",
      resultRef: record.id,
      expiresAt: new Date(Date.parse(timestamp) + 24 * 60 * 60 * 1000).toISOString(),
      createdAt: timestamp,
      updatedAt: timestamp
    };
    await this.repositories.idempotencyKeys.upsert(idempotencyRecord);
  }

  private async persistAcceptedUserMessage(session: AgentSessionRecord, record: AgentRunRecord, timestamp: string): Promise<void> {
    const content = readRunInputMessage(record.metadata?.input);
    if (content === undefined) return;
    const existing = readSessionMessageObjects(session.metadata);
    if (existing.some((message) => readMessageRunId(message) === record.id && readMessageSource(message) === "run_input")) return;
    const acceptedMessage: JsonObject = { role: "user", content, metadata: { source: "run_input", runId: record.id, recordedAt: timestamp, status: "accepted" } };
    const optimisticIndex = existing.findLastIndex((message) => message.role === "user" && message.content === content && readMessageRunId(message) === undefined);
    const messages = optimisticIndex === -1
      ? [...existing, acceptedMessage].slice(-80)
      : existing.map((message, index) => index === optimisticIndex ? { ...message, ...acceptedMessage, metadata: { ...(isJsonObject(message.metadata) ? message.metadata : {}), ...(acceptedMessage.metadata as JsonObject) } } : message).slice(-80);
    await this.repositories.agentSessions.upsert({
      ...session,
      metadata: { ...(session.metadata ?? {}), messages },
      updatedAt: timestamp
    });
  }

  private async updateRunQueueStatus(record: AgentRunRecord, status: "cancelled" | "expired" | "failed", timestamp: string): Promise<void> {
    const queueRecords = await this.repositories.runQueue.list();
    const queueRecord = queueRecords.find((candidate) => candidate.runId === record.id);
    if (queueRecord === undefined) {
      return;
    }
    await this.repositories.runQueue.upsert({ ...queueRecord, status, updatedAt: timestamp });
  }

  private async loadPackageManifest(packageRef: PackageRef): Promise<AgentPackageManifest> {
    const manifest = await this.repositories.agentPackages.get(packageRef.id);
    if (manifest === undefined) {
      throw new AgentPackageNotFoundError(packageRef.id);
    }
    if (manifest.version !== packageRef.version) {
      throw new AgentPackageVersionMismatchError(packageRef, manifest.version);
    }
    return manifest;
  }

  private async assertProductIntegrationCanCreateRun(productId: string): Promise<void> {
    const integration = await this.repositories.productIntegrations.get(productId);
    if (integration?.status === "disabled") {
      throw new ProductIntegrationDisabledError(productId);
    }
  }

  private async persistRunCreationEvidence({ record, manifest, policyHash, timestamp }: PersistRunCreationEvidenceInput): Promise<void> {
    const events = createRunCreationTraceEvents({ record, manifest, policyHash, timestamp });
    await Promise.all([
      ...events.map((event) => this.repositories.traceEvents.create(event)),
      this.repositories.auditRecords.create(createRunCreationAuditRecord({ record, manifest, policyHash, timestamp }))
    ]);
  }
}

function validRunDurationSeconds(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function readRunInputMessage(value: unknown): string | undefined {
  if (!isJsonObject(value)) return undefined;
  for (const key of ["message", "query", "task"] as const) {
    const content = value[key];
    if (typeof content === "string" && content.length > 0) return content;
  }
  return undefined;
}

function readSessionMessageObjects(metadata: JsonObject | undefined): JsonObject[] {
  const messages = metadata?.messages;
  return Array.isArray(messages)
    ? messages.filter((message): message is JsonObject => isJsonObject(message))
    : [];
}

function readMessageRunId(message: JsonObject): string | undefined {
  return isJsonObject(message.metadata) && typeof message.metadata.runId === "string" ? message.metadata.runId : undefined;
}

function readMessageSource(message: JsonObject): string | undefined {
  return isJsonObject(message.metadata) && typeof message.metadata.source === "string" ? message.metadata.source : undefined;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isArchivedSessionStatus(status: string): boolean {
  return status === "archived" || status === "closed";
}

interface PersistRunCreationEvidenceInput {
  readonly record: AgentRunRecord;
  readonly manifest: AgentPackageManifest;
  readonly policyHash: string;
  readonly timestamp: string;
}

interface RunCreationEvidenceInput extends PersistRunCreationEvidenceInput {}

export class RequiredCapabilityMissingError extends Error {
  readonly code = "project_required_capability_missing";
  constructor(readonly missingCapabilities: readonly string[]) {
    super(`AgentPackage required capabilities are not bound to the Project: ${missingCapabilities.join(", ")}`);
  }
}

function assertRequiredCapabilitiesAvailable(manifest: AgentPackageManifest, availableCapabilities: readonly string[]): void {
  const requiredCapabilities = manifest.environment?.requiredCapabilities ?? [];
  if (requiredCapabilities.length === 0) return;
  const available = new Set(availableCapabilities);
  const missing = requiredCapabilities.filter((capability) => !available.has(capability));
  if (missing.length > 0) throw new RequiredCapabilityMissingError(missing);
}

function createRunCreationTraceEvents({ record, manifest, policyHash, timestamp }: RunCreationEvidenceInput): readonly RunTraceEvent[] {
  const basePayload: JsonObject = {
    sessionId: record.sessionId,
    ...(record.projectId === undefined ? {} : { projectId: record.projectId }),
    productId: record.productId,
    workspaceId: record.workspaceId,
    actorUserId: record.actorUserId,
    packageId: record.packageRef.id,
    packageVersion: record.packageRef.version,
    ...(record.requestedAgentPackageId === undefined ? {} : { requestedAgentPackageId: record.requestedAgentPackageId }),
    ...(record.requestedAgentId === undefined ? {} : { requestedAgentId: record.requestedAgentId }),
    ...(record.resolvedAgentPackageSource === undefined ? {} : { resolvedAgentPackageSource: record.resolvedAgentPackageSource }),
    ...(record.resolvedAgentId === undefined ? {} : { resolvedAgentId: record.resolvedAgentId }),
    ...(record.resolvedAgentSource === undefined ? {} : { resolvedAgentSource: record.resolvedAgentSource })
  };

  const workspaceViewOffset = record.workspaceViewId === undefined ? 0 : 1;
  const providerSurfacePayload = {
    ...basePayload,
    runProviderSurfaceId: typeof record.metadata?.runProviderSurfaceId === "string" ? record.metadata.runProviderSurfaceId : ""
  };
  return [
    createRunTraceEvent(record.id, 1, "run.created", "system", timestamp, {
      ...basePayload,
      inputRef: record.inputRef
    }),
    createRunTraceEvent(record.id, 2, "run.session_resolved", "system", timestamp, {
      ...basePayload,
      environmentType: manifest.environment?.type ?? manifest.environment?.environmentType ?? "product_api"
    }),
    ...(record.workspaceViewId === undefined ? [] : [createRunTraceEvent(record.id, 3, "run.workspace_view_created", "system", timestamp, {
      ...basePayload,
      workspaceViewId: record.workspaceViewId
    })]),
    createRunTraceEvent(record.id, 3 + workspaceViewOffset, "run.package_loaded", "runtime", timestamp, {
      ...basePayload,
      packageDisplayName: manifest.displayName,
      runtimeAdapter: manifest.runtime.adapter ?? manifest.runtime.preferredAdapter
    }),
    createRunTraceEvent(record.id, 4 + workspaceViewOffset, "provider_surface_resolved", "permission_guard", timestamp, providerSurfacePayload),
    createRunTraceEvent(record.id, 5 + workspaceViewOffset, "run.permission_boundary_compiled", "permission_guard", timestamp, {
      ...basePayload,
      runPermissionBoundaryId: record.runPermissionBoundaryId ?? "",
      policyHash,
      sandboxRules: sandboxRulesForManifest(manifest)
    }),
    createRunTraceEvent(record.id, 6 + workspaceViewOffset, "run.context_packed", "system", timestamp, {
      ...basePayload,
      contextPatchIncluded: record.metadata !== undefined && "contextPatch" in record.metadata,
      productBusinessObjectsStored: false
    }),
    createRunTraceEvent(record.id, 7 + workspaceViewOffset, "run.worker_scheduled", "system", timestamp, {
      ...basePayload,
      queueId: `run_queue_${record.id}`,
      workerProfile: workerProfileForManifest(manifest),
      workerExecutionStarted: false
    })
  ];
}

function createRunTraceEvent(runId: string, sequence: number, type: string, actor: RunTraceEvent["actor"], timestamp: string, payload: JsonObject): RunTraceEvent {
  return {
    id: `trace_${runId}_${sequence.toString().padStart(4, "0")}`,
    runId,
    type,
    sequence,
    timestamp,
    actor,
    payload,
    redactionLevel: "partial"
  };
}

function createRunCreationAuditRecord({ record, manifest, policyHash, timestamp }: RunCreationEvidenceInput): AuditRecord {
  return {
    id: `audit_${record.id}_permission_boundary_compiled`,
    runId: record.id,
    actor: "control_plane",
    action: "run_permission_boundary.compiled",
    subject: {
      runId: record.id,
      sessionId: record.sessionId,
      ...(record.projectId === undefined ? {} : { projectId: record.projectId }),
      boundaryId: record.runPermissionBoundaryId ?? ""
    },
    details: {
      packageId: record.packageRef.id,
      packageVersion: record.packageRef.version,
      ...(record.workspaceViewId === undefined ? {} : { workspaceViewId: record.workspaceViewId }),
      allowedToolCount: manifest.tools?.length ?? 0,
      sandboxRules: sandboxRulesForManifest(manifest),
      policyHash,
      productBusinessObjectsStored: false
    },
    createdAt: timestamp
  };
}

function askToolsForManifest(manifest: AgentPackageManifest): readonly string[] {
  return manifest.tools?.filter((tool) => tool.decision === "ask").map((tool) => tool.name) ?? [];
}

function confirmationRulesForManifest(manifest: AgentPackageManifest) {
  return manifest.policy.rules
    ?.filter((rule) => rule.requiresHumanConfirmation === true)
    .flatMap((rule) => rule.match.tool === undefined ? [] : [{ tool: rule.match.tool, target: "user" as const, reason: rule.reason }]) ?? [];
}

function sandboxRulesForManifest(manifest: AgentPackageManifest) {
  const environmentType = manifest.environment?.type ?? manifest.environment?.environmentType ?? "product_api";
  const explicitProfileRef = manifest.environment?.sandboxProfileRef;
  if (explicitProfileRef !== undefined) return [{ scope: environmentType === "project_workspace" ? "workspace" as const : "run" as const, profileRef: explicitProfileRef, reason: "agent_package_sandbox_profile" }];
  if (environmentType === "product_api") return [{ scope: "none" as const, profileRef: "product-api-no-sandbox", reason: "product_api_no_sandbox_default" }];
  if (environmentType === "project_workspace") return [{ scope: "workspace" as const, profileRef: "coding-git-worktree-staged", reason: "project_workspace_staged_guard_default" }];
  if (environmentType === "eval" || environmentType === "sandbox") return [{ scope: "run" as const, profileRef: "high-risk-run-sandbox", reason: "high_risk_or_eval_sandbox_default" }];
  return [];
}

function resolveSessionRunAgent(manifest: AgentPackageManifest, input: CreateAgentRunInput, sessionMetadata: JsonObject | undefined): { readonly agent: AgentDefinition; readonly resolvedAgentSource: NonNullable<AgentRunRecord["resolvedAgentSource"]> } {
  if (!Array.isArray(manifest.agents) || manifest.agents.length === 0) {
    throw new AgentResolutionError("agent_not_found", { packageId: manifest.packageId, reason: "agent_package_has_no_agents" });
  }
  if (input.resolvedAgentId !== undefined) return resolveRunnableAgent(manifest, input.resolvedAgentId, input.resolvedAgentSource ?? "request");
  if (input.requestedAgentId !== undefined) return resolveRunnableAgent(manifest, input.requestedAgentId, "request");
  const sessionAgentId = readSessionResolvedAgentId(sessionMetadata);
  if (sessionAgentId !== undefined) return resolveRunnableAgent(manifest, sessionAgentId, readSessionResolvedAgentSource(sessionMetadata) ?? "session_default");
  return resolveRunnableAgent(manifest, manifest.defaultAgentId, "package_default");
}

function resolveRunnableAgent(manifest: AgentPackageManifest, agentId: string, source: NonNullable<AgentRunRecord["resolvedAgentSource"]>): { readonly agent: AgentDefinition; readonly resolvedAgentSource: NonNullable<AgentRunRecord["resolvedAgentSource"]> } {
  const agent = manifest.agents.find((candidate) => candidate.agentId === agentId);
  if (agent === undefined) throw new AgentResolutionError("agent_not_found", { packageId: manifest.packageId, agentId });
  if (agent.runnable?.fromRunRequest !== true) throw new AgentResolutionError("agent_not_runnable", { packageId: manifest.packageId, agentId });
  return { agent, resolvedAgentSource: source };
}

function allowedAgentIdsForManifest(manifest: AgentPackageManifest, rootAgentId: string): readonly string[] {
  const root = manifest.agents.find((agent) => agent.agentId === rootAgentId);
  const delegated = root?.delegation?.canDelegateTo ?? [];
  return Array.from(new Set([rootAgentId, ...delegated.filter((agentId) => manifest.agents.some((agent) => agent.agentId === agentId))]));
}

function agentRulesForManifest(manifest: AgentPackageManifest): RunPermissionBoundary["agentRules"] {
  const rules: Record<string, NonNullable<RunPermissionBoundary["agentRules"]>[string]> = {};
  for (const agent of manifest.agents) {
    if (agent.policyOverlay === undefined) continue;
    rules[agent.agentId] = {
      ...(agent.policyOverlay.allowedTools === undefined ? {} : { allowedTools: agent.policyOverlay.allowedTools }),
      ...(agent.policyOverlay.askTools === undefined ? {} : { askTools: agent.policyOverlay.askTools }),
      ...(agent.policyOverlay.deniedTools === undefined ? {} : { deniedTools: agent.policyOverlay.deniedTools }),
      ...(agent.policyOverlay.allowedContexts === undefined ? {} : { allowedContexts: agent.policyOverlay.allowedContexts }),
      ...(agent.policyOverlay.allowedWorkspaceActions === undefined ? {} : { allowedWorkspaceActions: agent.policyOverlay.allowedWorkspaceActions })
    };
  }
  return Object.keys(rules).length === 0 ? undefined : rules;
}

function readSessionResolvedAgentId(metadata: JsonObject | undefined): string | undefined {
  const resolution = readAgentResolution(metadata);
  return typeof resolution?.resolvedAgentId === "string" ? resolution.resolvedAgentId : undefined;
}

function readSessionResolvedAgentSource(metadata: JsonObject | undefined): AgentRunRecord["resolvedAgentSource"] | undefined {
  const resolution = readAgentResolution(metadata);
  const source = resolution?.resolvedAgentSource;
  return source === "request" || source === "session_default" || source === "project_default" || source === "package_default" || source === "single_runnable_agent" ? source : undefined;
}

function readSessionResolvedAgentPackageSource(metadata: JsonObject | undefined): AgentRunRecord["resolvedAgentPackageSource"] | undefined {
  const resolution = readAgentResolution(metadata);
  const source = resolution?.resolvedAgentPackageSource;
  return source === "request" || source === "session_binding" || source === "project_default" || source === "template_expanded_default" || source === "deployment_default" || source === "waggle_builtin_default" ? source : undefined;
}

function readAgentResolution(metadata: JsonObject | undefined): Record<string, unknown> | undefined {
  const value = metadata?.agentResolution;
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function createIdempotencyComparableRequest(input: CreateAgentRunInput): JsonObject {
  return {
    sessionId: input.sessionId,
    productId: input.productId ?? "",
    workspaceId: input.workspaceId ?? "",
    workspaceViewId: "",
    actorUserId: input.actorUserId ?? "",
    inputRef: input.inputRef ?? "",
    input: input.input ?? {},
    requestedAgentPackageId: input.requestedAgentPackageId ?? "",
    requestedAgentId: input.requestedAgentId ?? "",
    resolvedAgentPackageSource: input.resolvedAgentPackageSource ?? "",
    resolvedAgentId: input.resolvedAgentId ?? "",
    resolvedAgentSource: input.resolvedAgentSource ?? "",
    contextPatch: input.contextPatch ?? {},
    providerRequest: input.providerRequest ?? {},
      model: input.model ?? {},
      modelRequest: sanitizeRunModelRequestForMetadata(input.modelRequest)
  };
}

function sanitizeRunModelRequestForMetadata(request: RunModelRequest | undefined): JsonObject {
  if (request === undefined) return {};
  return {
    ...(request.connectionId === undefined ? {} : { connectionId: request.connectionId }),
    ...(request.providerId === undefined ? {} : { providerId: request.providerId }),
    ...(request.providerKind === undefined ? {} : { providerKind: request.providerKind }),
    ...(request.modelId === undefined ? {} : { modelId: request.modelId }),
    ...(request.smallModelId === undefined ? {} : { smallModelId: request.smallModelId }),
    ...(request.baseUrl === undefined ? {} : { baseUrl: request.baseUrl }),
    ...(request.settings === undefined ? {} : { settings: request.settings }),
    ...(request.reason === undefined ? {} : { reason: request.reason }),
    ...(request.credential === undefined ? {} : { credential: request.credential.type === "inline_api_key" ? { type: "inline_api_key", persist: false, ttlSeconds: request.credential.ttlSeconds, redacted: true } : { ...request.credential } })
  };
}

function sanitizeRunModelSurfaceForMetadata(surface: { readonly id: string; readonly providerId: string; readonly providerKind?: string; readonly connectionId?: string; readonly catalogVersion?: string; readonly modelId: string; readonly credentialSource: string; readonly credentialFingerprint?: string; readonly resolvedFrom: readonly string[] }): JsonObject {
  return {
    id: surface.id,
    providerId: surface.providerId,
    ...(surface.providerKind === undefined ? {} : { providerKind: surface.providerKind }),
    ...(surface.connectionId === undefined ? {} : { connectionId: surface.connectionId }),
    ...(surface.catalogVersion === undefined ? {} : { catalogVersion: surface.catalogVersion }),
    modelId: surface.modelId,
    credentialSource: surface.credentialSource,
    ...(surface.credentialFingerprint === undefined ? {} : { credentialFingerprint: surface.credentialFingerprint }),
    resolvedFrom: [...surface.resolvedFrom]
  };
}

function sanitizeModelSelectionForMetadata(model: ModelSelection): JsonObject {
  return {
    providerId: model.providerId,
    ...(model.providerKind === undefined ? {} : { providerKind: model.providerKind }),
    model: model.model,
    ...(model.baseUrl === undefined ? {} : { baseUrl: model.baseUrl }),
    ...(model.thinkingLevel === undefined ? {} : { thinkingLevel: model.thinkingLevel }),
    ...(model.credentialRef === undefined ? {} : { credentialRef: { kind: model.credentialRef.kind, ref: model.credentialRef.ref, ...(model.credentialRef.productId === undefined ? {} : { productId: model.credentialRef.productId }) } })
  };
}

function createRunIdempotencyRecordId(sessionId: string, key: string): string {
  return `create_run:${sessionId}:${key}`;
}

function workerProfileForManifest(manifest: AgentPackageManifest): RunQueueRecord["workerProfile"] {
  return manifest.runtime.workerProfile ?? "product_api";
}

function createRunQueueRecord({ record, manifest, timestamp }: { readonly record: AgentRunRecord; readonly manifest: AgentPackageManifest; readonly timestamp: string }): RunQueueRecord {
  return {
    id: `run_queue_${record.id}`,
    runId: record.id,
    sessionId: record.sessionId,
    productId: record.productId,
    workspaceId: record.workspaceId,
    workerProfile: workerProfileForManifest(manifest),
    status: "queued",
    priority: 0,
    availableAt: timestamp,
    attempts: 0,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function isTerminalStatus(status: RunStatus): boolean {
  return status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired";
}

function sanitizeFailureReason(reason: string): string {
  return reason.replace(/(token|secret|password|key)=([^\s]+)/gi, "$1=[redacted]");
}

interface RunPermissionBoundaryStorageRecordInput {
  readonly boundary: Readonly<RunPermissionBoundary>;
  readonly manifest: AgentPackageManifest;
}

function toRunPermissionBoundaryStorageRecord({ boundary, manifest }: RunPermissionBoundaryStorageRecordInput): RunPermissionBoundaryStorageRecord {
  const toolSchemaHash = stableHash(manifest.toolManifest ?? manifest.tools);
  const packageHash = stableHash(manifest);
  return {
    kind: "RunPermissionBoundaryStorageRecord",
    boundaryId: boundary.boundaryId,
    runId: boundary.runId,
    sessionId: boundary.sessionId,
    packageId: boundary.packageId,
    productId: boundary.productId,
    workspaceId: boundary.workspaceId,
    actorUserId: boundary.actorUserId,
    packageVersion: boundary.packageVersion,
    ...(boundary.rootAgentId === undefined ? {} : { rootAgentId: boundary.rootAgentId }),
    ...(boundary.allowedAgentIds === undefined ? {} : { allowedAgentIds: boundary.allowedAgentIds }),
    ...(boundary.agentRules === undefined ? {} : { agentRules: boundary.agentRules }),
    ...(boundary.agentGraphHash === undefined ? {} : { agentGraphHash: boundary.agentGraphHash }),
    environmentRef: boundary.environmentRef,
    allowedTools: boundary.allowedTools,
    deniedTools: boundary.deniedTools,
    askTools: boundary.askTools,
    confirmationRules: boundary.confirmationRules.map((rule) => ({ ...rule })),
    ...(boundary.providerRules === undefined ? {} : { providerRules: { ...boundary.providerRules } }),
    ...(boundary.modelRules === undefined ? {} : { modelRules: { ...boundary.modelRules } }),
    sandboxRules: boundary.sandboxRules.map((rule) => ({ ...rule })),
    auditRequired: boundary.auditRequired,
    policyHash: boundary.policyHash,
    toolSchemaHash,
    packageHash,
    boundaryHash: stableHash({ boundaryId: boundary.boundaryId, policyHash: boundary.policyHash, toolSchemaHash, packageHash }),
    verification: {
      mode: boundary.signature === undefined ? "none" : "signed",
      issuer: boundary.issuer ?? "control_plane",
      audience: boundary.audience ?? "tool_proxy"
    },
    status: "active",
    compiledAt: boundary.compiledAt,
    expiresAt: boundary.expiresAt
  };
}
