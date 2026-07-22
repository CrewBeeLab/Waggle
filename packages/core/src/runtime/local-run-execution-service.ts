import { createHash, randomUUID } from "node:crypto";
import type {
  AgentPackageManifest,
  AgentRunRecord,
  JsonObject,
  ModelSelection,
  RuntimeAdapter,
  RuntimeAdapterHealth,
  RuntimeAdapterKind,
  RuntimeExecutionInput,
  RuntimeExecutionResult,
  RuntimeMessage,
  RuntimeEventSink,
  RuntimeToolCallResult,
  RunPermissionBoundary,
  RunStatus,
  RunTraceEvent,
  ToolDefinition
} from "@crewbeelab/waggle-protocol";
import { scheduleDurableCallbackEvent } from "../events/durable-callbacks.js";
import { ProviderHttpClient, providerCredentialResolverFromEnv } from "../product-integration/provider-http-client.js";
import type { AuditRecord, RunQueueRecord, WaggleRepositories, WorkerHeartbeatRecord, WorkerLeaseRecord } from "../storage/repositories.js";
import { AgentRunRepositoryService } from "../sessions/agent-run-repository-service.js";
import { storageRecordToRunPermissionBoundary } from "../sessions/run-permission-boundary-repository-service.js";
import { WaggleRuntimeToolExecutor, type ProductToolProviderClient } from "./runtime-tool-executor.js";
import { classifyModelRuntimeFailure } from "./model-runtime-failure.js";

export interface RunExecutionServiceOptions {
  readonly runtimeAdapter?: RuntimeAdapter;
  readonly productToolProvider?: ProductToolProviderClient;
  readonly defaultModel?: ModelSelection;
  readonly now?: () => string;
  readonly leaseTtlMs?: number;
  readonly defaultRunTimeoutMs?: number;
  readonly defaultRunProgressTimeoutMs?: number;
}

export interface ExecuteRunInput {
  readonly runId: string;
  readonly workerId?: string;
  readonly poolId?: string;
}

export interface ExecuteNextRunInput {
  readonly workerId?: string;
  readonly poolId?: string;
}

export interface RunExecutionServiceResult {
  readonly run: AgentRunRecord;
  readonly runtimeResult: RuntimeExecutionResult;
  readonly queue: RunQueueRecord;
  readonly lease: WorkerLeaseRecord;
}

export class RunExecutionError extends Error {
  constructor(
    readonly code: "run_not_found" | "run_queue_not_found" | "run_not_schedulable" | "run_permission_boundary_not_found" | "session_not_found" | "agent_package_not_found",
    message: string,
    readonly runId: string
  ) {
    super(message);
    this.name = "RunExecutionError";
  }
}

interface RunExecutionAbortReason {
  readonly kind: "cancelled" | "hard_timeout" | "progress_timeout";
  readonly terminalOverride: Extract<RunStatus, "cancelled" | "expired">;
  readonly message: string;
}

interface ActiveRunExecution {
  readonly controller: AbortController;
  reason?: RunExecutionAbortReason;
  readonly workerId: string;
  readonly leaseId: string;
}

interface RunExecutionAbortScope {
  readonly controller: AbortController;
  reason(): RunExecutionAbortReason | undefined;
  waitForAbort(): Promise<RunExecutionAbortReason>;
  recordProgress(): void;
  dispose(): void;
}

interface CompleteRunInput {
  readonly run: AgentRunRecord;
  readonly queue: RunQueueRecord;
  readonly lease: WorkerLeaseRecord;
  readonly runtimeResult: RuntimeExecutionResult;
  readonly terminalOverride?: Extract<RunStatus, "cancelled" | "expired">;
  readonly leaseCompletionStatus?: Extract<WorkerLeaseRecord["status"], "released" | "expired">;
}

interface CompleteRunInputBuilder {
  readonly run: AgentRunRecord;
  readonly queue: RunQueueRecord;
  readonly lease: WorkerLeaseRecord;
  readonly runtimeResult: RuntimeExecutionResult;
  readonly terminalOverride: Extract<RunStatus, "cancelled" | "expired"> | undefined;
  readonly leaseCompletionStatus?: Extract<WorkerLeaseRecord["status"], "released" | "expired">;
}

export class LocalRunExecutionService {
  private readonly runtimeAdapter: RuntimeAdapter;
  private readonly productToolProvider: ProductToolProviderClient | undefined;
  private readonly defaultModel: ModelSelection;
  private readonly now: () => string;
  private readonly leaseTtlMs: number;
  private readonly defaultRunTimeoutMs: number;
  private readonly defaultRunProgressTimeoutMs: number;
  private readonly activeExecutions = new Map<string, ActiveRunExecution>();

  constructor(private readonly repositories: WaggleRepositories, options: RunExecutionServiceOptions = {}) {
    this.runtimeAdapter = options.runtimeAdapter ?? new LocalMockRuntimeAdapter();
    this.productToolProvider = options.productToolProvider;
    this.defaultModel = options.defaultModel ?? { providerId: "local_faux", model: "local-deterministic-runtime" };
    this.now = options.now ?? (() => new Date().toISOString());
    this.leaseTtlMs = options.leaseTtlMs ?? 60_000;
    this.defaultRunTimeoutMs = options.defaultRunTimeoutMs ?? 900_000;
    this.defaultRunProgressTimeoutMs = options.defaultRunProgressTimeoutMs ?? 120_000;
  }

  async executeNext(input: ExecuteNextRunInput = {}): Promise<RunExecutionServiceResult | undefined> {
    await this.reapExpiredRuns();
    const timestamp = this.now();
    const queued = (await this.repositories.runQueue.list())
      .filter((record) => record.status === "queued" && record.availableAt <= timestamp)
      .sort(compareQueueRecords)[0];
    if (queued === undefined) {
      return undefined;
    }
    return this.executeRun({ runId: queued.runId, ...(input.workerId === undefined ? {} : { workerId: input.workerId }), ...(input.poolId === undefined ? {} : { poolId: input.poolId }) });
  }

  async executeRun(input: ExecuteRunInput): Promise<RunExecutionServiceResult> {
    const workerId = input.workerId ?? `local_worker_${randomUUID()}`;
    const poolId = input.poolId ?? "local-product-api";
    const claim = await this.claimRun({ runId: input.runId, workerId, poolId });
    let runningRun: AgentRunRecord | undefined;
    let abortScope: RunExecutionAbortScope | undefined;
    let stopLeaseHeartbeat: (() => void) | undefined;
    try {
      runningRun = await this.markRunRunning({ run: claim.run, queue: claim.queue, lease: claim.lease });
      abortScope = await this.createRunExecutionAbortScope(runningRun);
      this.activeExecutions.set(runningRun.id, { controller: abortScope.controller, workerId, leaseId: claim.lease.id });
      stopLeaseHeartbeat = this.startLeaseHeartbeat(claim.lease);
      const runtimeResult = await this.executeRuntimeWithWatchdog(runningRun, abortScope);
      const completed = await this.completeRunFromRuntimeResult(completeRunInput({ run: runningRun, queue: claim.queue, lease: claim.lease, runtimeResult, terminalOverride: abortScope.reason()?.terminalOverride }));
      return completed;
    } catch (error) {
      if (runningRun === undefined) {
        await this.releaseLease(claim.lease, "revoked");
        const currentRun = await this.repositories.agentRuns.get(claim.run.id);
        const queueStatus = currentRun !== undefined && isTerminalStatus(currentRun.status) ? terminalQueueStatus(currentRun.status) : "failed";
        await this.updateQueue({ ...claim.queue, status: queueStatus, updatedAt: this.now() });
        throw error;
      }
      const runtimeResult = runtimeFailureResult(runningRun.id, error);
      await this.completeRunFromRuntimeResult(completeRunInput({ run: runningRun, queue: claim.queue, lease: claim.lease, runtimeResult, terminalOverride: abortScope?.reason()?.terminalOverride }));
      throw error;
    } finally {
      if (runningRun !== undefined) {
        this.activeExecutions.delete(runningRun.id);
      }
      abortScope?.dispose();
      stopLeaseHeartbeat?.();
    }
  }

  async cancelRun(runId: string, reason = "cancelled_by_request"): Promise<AgentRunRecord> {
    const active = this.activeExecutions.get(runId);
    if (active !== undefined) {
      active.reason = { kind: "cancelled", terminalOverride: "cancelled", message: reason };
      active.controller.abort(new Error(reason));
      this.requestRuntimeAbort(runId, reason);
    }
    return new AgentRunRepositoryService(this.repositories, this.now).cancel(runId, reason);
  }

  async reapExpiredRuns(): Promise<readonly AgentRunRecord[]> {
    const timestamp = this.now();
    const acceptedRuns = (await this.repositories.agentRuns.list()).filter((run) =>
      run.status === "worker_scheduled"
      && !this.activeExecutions.has(run.id)
    );
    const runs = new AgentRunRepositoryService(this.repositories, this.now);
    const expiredRuns: AgentRunRecord[] = [];
    for (const run of acceptedRuns) {
      const queue = await this.queueForRun(run.id);
      if (queue?.status !== "queued") continue;
      const deadline = await this.acceptedRunDeadline(run);
      if (deadline > timestamp) continue;
      const expired = await runs.expireIfScheduled(run.id, `run_execute_intent_expired:${Math.max(0, Date.parse(deadline) - Date.parse(run.createdAt))}ms`);
      if (expired !== undefined) expiredRuns.push(expired);
    }
    const expiredLeases = (await this.repositories.workerLeases.list()).filter((lease) =>
      lease.status === "active"
      && lease.runId !== undefined
      && lease.expiresAt <= timestamp
      && !this.activeExecutions.has(lease.runId)
    );
    for (const lease of expiredLeases) {
      const run = lease.runId === undefined ? undefined : await this.repositories.agentRuns.get(lease.runId);
      const queue = lease.runId === undefined ? undefined : await this.queueForRun(lease.runId);
      if (run === undefined || queue === undefined || isTerminalStatus(run.status)) {
        await this.releaseLease(lease, "expired");
        continue;
      }
      const runtimeResult: RuntimeExecutionResult = {
        runId: run.id,
        status: "failed",
        error: "worker_lease_expired_before_terminal_state"
      };
      const completed = await this.completeRunFromRuntimeResult({
        run,
        queue,
        lease,
        runtimeResult,
        terminalOverride: "expired",
        leaseCompletionStatus: "expired"
      });
      expiredRuns.push(completed.run);
    }
    return expiredRuns;
  }

  private async claimRun(input: Required<ExecuteRunInput> & { readonly poolId: string }): Promise<{ readonly run: AgentRunRecord; readonly queue: RunQueueRecord; readonly lease: WorkerLeaseRecord }> {
    const run = await this.repositories.agentRuns.get(input.runId);
    if (run === undefined) {
      throw new RunExecutionError("run_not_found", `AgentRun not found: ${input.runId}`, input.runId);
    }
    if (isTerminalStatus(run.status) || run.status === "running" || run.status === "waiting_for_confirmation" || run.status === "waiting_for_tool") {
      throw new RunExecutionError("run_not_schedulable", `AgentRun is not schedulable from status ${run.status}: ${input.runId}`, input.runId);
    }
    const queue = await this.queueForRun(input.runId);
    if (queue === undefined) {
      throw new RunExecutionError("run_queue_not_found", `RunQueue record not found for run: ${input.runId}`, input.runId);
    }
    if (queue.status !== "queued") {
      throw new RunExecutionError("run_not_schedulable", `RunQueue is not queued from status ${queue.status}: ${input.runId}`, input.runId);
    }
    const timestamp = this.now();
    const lease: WorkerLeaseRecord = {
      id: `lease_${input.runId}_${randomUUID()}`,
      workerId: input.workerId,
      runId: input.runId,
      poolId: input.poolId,
      status: "active",
      acquiredAt: timestamp,
      expiresAt: new Date(Date.parse(timestamp) + this.leaseTtlMs).toISOString(),
      heartbeatAt: timestamp,
      metadata: { runner: "local_run_execution_service" }
    };
    await this.repositories.workerLeases.create(lease);
    await this.repositories.workerHeartbeats.upsert(createWorkerHeartbeat({ workerId: input.workerId, poolId: input.poolId, runId: input.runId, timestamp }));
    const claimedQueue: RunQueueRecord = { ...queue, status: "claimed", leaseId: lease.id, attempts: queue.attempts + 1, updatedAt: timestamp };
    await this.updateQueue(claimedQueue);
    return { run, queue: claimedQueue, lease };
  }

  private async markRunRunning({ run, queue, lease }: { readonly run: AgentRunRecord; readonly queue: RunQueueRecord; readonly lease: WorkerLeaseRecord }): Promise<AgentRunRecord> {
    const timestamp = this.now();
    const running: AgentRunRecord = {
      ...run,
      status: "running",
      startedAt: run.startedAt ?? timestamp,
      updatedAt: timestamp,
      workerId: lease.workerId,
      metadata: {
        ...run.metadata,
        runner: {
          workerId: lease.workerId,
          leaseId: lease.id,
          poolId: lease.poolId,
          runtimeAdapter: this.runtimeAdapter.id
        }
      }
    };
    const transition = await this.repositories.agentRuns.transitionToRunning(running);
    if (!transition.transitioned) {
      throw new RunExecutionError("run_not_schedulable", `AgentRun lost scheduling authority from status ${transition.record?.status ?? "missing"}: ${run.id}`, run.id);
    }
    await this.updateQueue({ ...queue, status: "running", updatedAt: timestamp });
    await this.appendTraceEvent(run.id, "run.started", "runtime", timestamp, { workerId: lease.workerId, leaseId: lease.id, runtimeAdapter: this.runtimeAdapter.id });
    await this.appendTraceEvent(run.id, "run.progress", "runtime", timestamp, { phase: "preparing", lastProgressAt: timestamp });
    await this.persistAudit({ id: `audit_${run.id}_run_started`, runId: run.id, actor: "runner_worker", action: "run.started", subject: { runId: run.id, workerId: lease.workerId }, details: { runtimeAdapter: this.runtimeAdapter.id }, createdAt: timestamp });
    return running;
  }

  private async createRuntimeExecutionInput(run: AgentRunRecord, abortScope: RunExecutionAbortScope): Promise<RuntimeExecutionInput> {
    const session = await this.repositories.agentSessions.get(run.sessionId);
    if (session === undefined) {
      throw new RunExecutionError("session_not_found", `AgentSession not found: ${run.sessionId}`, run.id);
    }
    const manifest = await this.repositories.agentPackages.get(run.packageRef.id);
    if (manifest === undefined) {
      throw new RunExecutionError("agent_package_not_found", `AgentPackage not found: ${run.packageRef.id}`, run.id);
    }
    const boundaryRecord = run.runPermissionBoundaryId === undefined ? undefined : await this.repositories.runPermissionBoundaries.get(run.runPermissionBoundaryId);
    if (boundaryRecord === undefined) {
      throw new RunExecutionError("run_permission_boundary_not_found", `RunPermissionBoundary not found for run: ${run.id}`, run.id);
    }
    const runPermissionBoundary = storageRecordToRunPermissionBoundary(boundaryRecord);
    const allowedTools = await this.resolveAllowedTools(runPermissionBoundary);
    const runModelSurface = run.runModelSurfaceId === undefined ? undefined : await this.repositories.runModelSurfaces.get(run.runModelSurfaceId);
    const workspaceView = run.workspaceViewId === undefined ? undefined : await this.repositories.runWorkspaceViews.get(run.workspaceViewId);
    const sandbox = workspaceView === undefined ? {
      runRoot: `/waggle/runs/${run.id}`,
      cwd: `/waggle/runs/${run.id}/workspace`,
      agentDir: `/waggle/runs/${run.id}/agent`,
      scratchDir: `/waggle/runs/${run.id}/scratch`,
      packageDir: `/waggle/runs/${run.id}/package`,
      contextDir: `/waggle/runs/${run.id}/context`,
      filesystem: "ephemeral_readonly_root" as const
    } : {
      runRoot: workspaceView.runDir,
      cwd: workspaceView.rootPath ?? workspaceView.cwdUri,
      agentDir: workspaceView.patchDir,
      scratchDir: workspaceView.scratchDir,
      packageDir: workspaceView.contextDir,
      contextDir: workspaceView.contextDir,
      filesystem: workspaceView.accessMode
    };
    return {
      runId: run.id,
      projectId: run.projectId ?? run.sessionId,
      sessionId: run.sessionId,
      packageId: run.packageRef.id,
      packageVersion: run.packageRef.version,
      productId: run.productId,
      workspaceId: run.workspaceId,
      actorUserId: run.actorUserId,
      prompt: extractRunPrompt(run),
      systemPrompt: createSystemPrompt(manifest),
      contextMessages: await this.createContextMessages(run),
      packageBundle: createPackageBundle(manifest),
      allowedTools,
      runPermissionBoundary,
      ...(workspaceView === undefined ? {} : { workspace: workspaceView }),
      sandbox,
        model: {
          ...resolveRuntimeModelSelection(run.model, this.defaultModel),
          gateway: "waggle_model_gateway",
          source: run.runModelSurfaceId === undefined ? (run.model === undefined ? "waggle_default" : "run_request") : "run_model_surface",
          ...(run.runModelSurfaceId === undefined ? {} : { runModelSurfaceId: run.runModelSurfaceId }),
          ...(runModelSurface === undefined ? {} : { settings: runModelSurface.settings }),
          rawProviderKeysAvailableToRunner: false
        },
      eventSink: new RepositoryRuntimeEventSink(this.repositories, run.id, this.now, () => abortScope.recordProgress()),
      toolExecutor: new WaggleRuntimeToolExecutor(this.repositories, this.productToolProvider, this.now),
      abortSignal: abortScope.controller.signal
    };
  }

  private async resolveAllowedTools(boundary: RunPermissionBoundary): Promise<readonly ToolDefinition[]> {
    const registered = await this.repositories.toolDefinitions.list();
    return boundary.allowedTools.flatMap((toolName) => {
      const tool = registered.find((candidate) => candidate.name === toolName);
      return tool === undefined ? [] : [tool];
    });
  }

  private async completeRunFromRuntimeResult({ run, queue, lease, runtimeResult, terminalOverride, leaseCompletionStatus = "released" }: CompleteRunInput): Promise<RunExecutionServiceResult> {
    const timestamp = this.now();
    const currentRun = await this.repositories.agentRuns.get(run.id);
    if (currentRun !== undefined && isTerminalStatus(currentRun.status)) {
      const completedQueue = await this.updateQueue({ ...queue, status: terminalQueueStatus(currentRun.status), updatedAt: timestamp });
      const releasedLease = await this.releaseLease(lease, leaseCompletionStatus);
      await this.completeWorkerHeartbeat(releasedLease);
      return { run: currentRun, runtimeResult, queue: completedQueue, lease: releasedLease };
    }

    const status = terminalOverride ?? (runtimeResult.status === "completed" ? "succeeded" : runtimeResult.status);
    const desiredRun: AgentRunRecord = {
      ...run,
      status,
      completedAt: timestamp,
      updatedAt: timestamp,
      ...terminalFailureFor(status, runtimeResult),
      resultSummary: createResultSummary(runtimeResult)
    };
    const transition = await this.repositories.agentRuns.transitionToTerminal(desiredRun);
    if (transition.record === undefined) throw new Error(`AgentRun not found during terminal transition: ${run.id}`);
    if (!transition.transitioned) {
      const completedQueue = await this.updateQueue({ ...queue, status: terminalQueueStatus(transition.record.status), updatedAt: timestamp });
      const releasedLease = await this.releaseLease(lease, leaseCompletionStatus);
      await this.completeWorkerHeartbeat(releasedLease);
      return { run: transition.record, runtimeResult, queue: completedQueue, lease: releasedLease };
    }
    const completedRun = transition.record;
    const queueStatus = terminalQueueStatus(status);
    const completedQueue = await this.updateQueue({ ...queue, status: queueStatus, updatedAt: timestamp });
    const releasedLease = await this.releaseLease(lease, leaseCompletionStatus);
    await this.completeWorkerHeartbeat(releasedLease);
    await this.appendTraceEvent(run.id, "run.progress", "runtime", timestamp, { phase: "finalizing", lastProgressAt: timestamp });
    await this.appendTraceEvent(run.id, terminalTraceEventType(status), "runtime", timestamp, createTerminalTracePayload(runtimeResult, releasedLease));
    await this.persistAudit({ id: `audit_${run.id}_run_${status}`, runId: run.id, actor: "runner_worker", action: `run.${status}`, subject: { runId: run.id, workerId: lease.workerId }, details: createResultSummary(runtimeResult), createdAt: timestamp });
    await this.persistSessionHistory({ run: completedRun, runtimeResult, timestamp });
    await scheduleDurableCallbackEvent(this.repositories, {
      aggregateType: "run",
      aggregateId: run.id,
      productId: run.productId,
      runId: run.id,
      eventType: terminalTraceEventType(status),
      payload: {
        runId: run.id,
        sessionId: run.sessionId,
        status,
        resultSummary: createResultSummary(runtimeResult),
        workerId: lease.workerId,
        leaseId: lease.id
      },
      now: timestamp
    });
    return { run: completedRun, runtimeResult, queue: completedQueue, lease: releasedLease };
  }

  private async createRunExecutionAbortScope(run: AgentRunRecord): Promise<RunExecutionAbortScope> {
    const controller = new AbortController();
    let reason: RunExecutionAbortReason | undefined;
    let disposed = false;
    const timeoutMs = await this.resolveRunTimeoutMs(run);
    const progressTimeoutMs = Math.min(timeoutMs, this.defaultRunProgressTimeoutMs);
    let progressTimeout: ReturnType<typeof globalThis.setTimeout>;
    let resolveAbort!: (value: RunExecutionAbortReason) => void;
    const aborted = new Promise<RunExecutionAbortReason>((resolve) => {
      resolveAbort = resolve;
    });
    const readReason = (): RunExecutionAbortReason | undefined => reason ?? this.activeExecutions.get(run.id)?.reason;
    const trigger = (nextReason: RunExecutionAbortReason): void => {
      if (disposed || readReason() !== undefined) return;
      reason = nextReason;
      controller.abort(new Error(nextReason.message));
    };
    const resetProgressTimeout = (): void => {
      if (disposed) return;
      globalThis.clearTimeout(progressTimeout);
      progressTimeout = globalThis.setTimeout(() => {
        void this.repositories.agentRuns.get(run.id).then((currentRun) => {
          if (currentRun?.status === "waiting_for_confirmation") {
            resetProgressTimeout();
            return;
          }
          trigger({
            kind: "progress_timeout",
            terminalOverride: "expired",
            message: `run_progress_timeout:${progressTimeoutMs}ms`
          });
        }).catch(() => trigger({
          kind: "progress_timeout",
          terminalOverride: "expired",
          message: `run_progress_timeout:${progressTimeoutMs}ms`
        }));
      }, progressTimeoutMs);
    };
    const hardTimeout = globalThis.setTimeout(() => trigger({
      kind: "hard_timeout",
      terminalOverride: "expired",
      message: `run_timeout_expired:${timeoutMs}ms`
    }), timeoutMs);
    controller.signal.addEventListener("abort", () => {
      resolveAbort(readReason() ?? { kind: "cancelled", terminalOverride: "cancelled", message: "run_aborted" });
    }, { once: true });
    resetProgressTimeout();
    return {
      controller,
      reason: readReason,
      waitForAbort: () => aborted,
      recordProgress: resetProgressTimeout,
      dispose: () => {
        disposed = true;
        globalThis.clearTimeout(hardTimeout);
        globalThis.clearTimeout(progressTimeout);
      }
    };
  }

  private async executeRuntimeWithWatchdog(run: AgentRunRecord, abortScope: RunExecutionAbortScope): Promise<RuntimeExecutionResult> {
    const adapterOutcome = this.createRuntimeExecutionInput(run, abortScope).then((input) => {
      const existingReason = abortScope.reason();
      if (existingReason !== undefined) {
        return {
          runId: run.id,
          status: existingReason.kind === "cancelled" ? "cancelled" as const : "failed" as const,
          error: existingReason.message
        };
      }
      return this.runtimeAdapter.execute(input);
    }).then(
      (runtimeResult) => ({ kind: "result" as const, runtimeResult }),
      (error: unknown) => ({ kind: "error" as const, error })
    );
    const outcome = await Promise.race([
      adapterOutcome,
      abortScope.waitForAbort().then((abortReason) => ({ kind: "abort" as const, abortReason }))
    ]);
    if (outcome.kind === "result") return outcome.runtimeResult;
    if (outcome.kind === "error") return runtimeFailureResult(run.id, outcome.error);
    this.requestRuntimeAbort(run.id, outcome.abortReason.message);
    return {
      runId: run.id,
      status: outcome.abortReason.kind === "cancelled" ? "cancelled" : "failed",
      error: outcome.abortReason.message
    };
  }

  private requestRuntimeAbort(runId: string, reason: string): void {
    try {
      void this.runtimeAdapter.abort?.(runId, reason).catch(() => undefined);
    } catch {
      // Terminalization is owned by Waggle even when adapter cleanup fails synchronously.
    }
  }

  private startLeaseHeartbeat(lease: WorkerLeaseRecord): () => void {
    const intervalMs = Math.max(10, Math.min(10_000, Math.floor(this.leaseTtlMs / 3)));
    const interval = globalThis.setInterval(() => {
      void this.heartbeatLease(lease.id).catch(() => undefined);
    }, intervalMs);
    interval.unref?.();
    return () => globalThis.clearInterval(interval);
  }

  private async heartbeatLease(leaseId: string): Promise<void> {
    const lease = await this.repositories.workerLeases.get(leaseId);
    if (lease === undefined || lease.status !== "active") return;
    const timestamp = this.now();
    await this.repositories.workerLeases.upsert({
      ...lease,
      heartbeatAt: timestamp,
      expiresAt: new Date(Date.parse(timestamp) + this.leaseTtlMs).toISOString()
    });
    const heartbeat = await this.repositories.workerHeartbeats.get(`heartbeat_${lease.workerId}`);
    if (heartbeat !== undefined) {
      await this.repositories.workerHeartbeats.upsert({ ...heartbeat, observedAt: timestamp });
    }
  }

  private async resolveRunTimeoutMs(run: AgentRunRecord): Promise<number> {
    const project = run.projectId === undefined ? undefined : await this.repositories.projects.get(run.projectId);
    const seconds = project?.policy.maxRunDurationSeconds;
    return typeof seconds === "number" && seconds > 0 ? seconds * 1000 : this.defaultRunTimeoutMs;
  }

  private async acceptedRunDeadline(run: AgentRunRecord): Promise<string> {
    const boundary = run.runPermissionBoundaryId === undefined ? undefined : await this.repositories.runPermissionBoundaries.get(run.runPermissionBoundaryId);
    if (boundary?.expiresAt !== undefined) return boundary.expiresAt;
    return new Date(Date.parse(run.createdAt) + await this.resolveRunTimeoutMs(run)).toISOString();
  }

  private async createContextMessages(run: AgentRunRecord): Promise<readonly RuntimeMessage[]> {
    const session = await this.repositories.agentSessions.get(run.sessionId);
    const allRuns = await this.repositories.agentRuns.list();
    const allToolCalls = await this.repositories.toolCalls.list();
    const priorRuns = allRuns
      .filter((candidate) => candidate.sessionId === run.sessionId && candidate.id !== run.id && candidate.createdAt <= run.createdAt)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .slice(-8);
    const projectRuns = run.projectId === undefined ? [] : allRuns
      .filter((candidate) => candidate.projectId === run.projectId && candidate.sessionId !== run.sessionId && candidate.createdAt <= run.createdAt)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .slice(-4);
    const messages: RuntimeMessage[] = [];

    for (const message of readSessionMessages(session?.metadata)) {
      messages.push(message);
    }

    messages.push(...await this.createProviderContextMessages(run));

    const summary = readJsonObject(session?.metadata, "sessionSummary");
    if (summary !== undefined) {
      messages.push({ role: "user", content: `Session summary for resume:\n${stringifyContext(summary)}`, metadata: { source: "session_summary", sessionId: run.sessionId } });
    }

    for (const priorRun of priorRuns) {
      const prompt = extractRunPrompt(priorRun);
      if (prompt.length > 0) {
        messages.push({ role: "user", content: prompt, metadata: { source: "prior_run_input", runId: priorRun.id } });
      }
      const toolCalls = allToolCalls.filter((toolCall) => toolCall.runId === priorRun.id).slice(-6);
      if (toolCalls.length > 0) {
        messages.push({ role: "user", content: `Prior tool calls/results for ${priorRun.id}:\n${toolCalls.map(toolCallSummary).join("\n")}`, metadata: { source: "prior_tool_calls", runId: priorRun.id } });
      }
      const finalText = readString(priorRun.resultSummary, "finalText");
      const error = readString(priorRun.resultSummary, "error");
      if (finalText !== undefined) {
        messages.push({ role: "assistant", content: finalText, metadata: { source: "prior_run_result", runId: priorRun.id } });
      } else if (error !== undefined) {
        messages.push({ role: "assistant", content: `Prior run ${priorRun.id} failed: ${error}`, metadata: { source: "prior_run_result", runId: priorRun.id } });
      }
    }

    for (const projectRun of projectRuns) {
      const prompt = extractRunPrompt(projectRun);
      const toolCalls = allToolCalls.filter((toolCall) => toolCall.runId === projectRun.id).slice(-4);
      const finalText = readString(projectRun.resultSummary, "finalText");
      const error = readString(projectRun.resultSummary, "error");
      messages.push({
        role: "user",
        content: [
          `Project history from session ${projectRun.sessionId}, run ${projectRun.id}:`,
          ...(prompt.length === 0 ? [] : [`input=${prompt}`]),
          ...(toolCalls.length === 0 ? [] : [`toolCalls=\n${toolCalls.map(toolCallSummary).join("\n")}`]),
          ...(finalText === undefined ? [] : [`assistant=${finalText}`]),
          ...(error === undefined ? [] : [`error=${error}`])
        ].join("\n"),
        metadata: { source: "project_history", projectId: run.projectId, sessionId: projectRun.sessionId, runId: projectRun.id }
      });
    }

    const contextPatch = readJsonObject(run.metadata, "contextPatch");
    if (contextPatch !== undefined) {
      messages.push({ role: "user", content: `Current run context patch:\n${stringifyContext(contextPatch)}`, metadata: { source: "current_context_patch", runId: run.id } });
    }

    return messages.slice(-40);
  }

  private async createProviderContextMessages(run: AgentRunRecord): Promise<readonly RuntimeMessage[]> {
    const surface = (await this.repositories.runProviderSurfaces.list()).find((candidate) => candidate.runId === run.id);
    if (surface === undefined || surface.contexts.length === 0) return [];
    const messages: RuntimeMessage[] = [];
    const client = new ProviderHttpClient({ now: this.now, credentialResolver: providerCredentialResolverFromEnv });
    for (const context of surface.contexts.filter((candidate) => candidate.freshness === "run_start")) {
      const installation = await this.repositories.providerInstallations.get(context.providerInstallationId);
      if (installation === undefined || installation.status !== "active") continue;
      const contextFetchId = `ctx_${run.id}_${safeContextId(context.contextKey)}`;
      const response = await client.fetchContext({
        installation,
        projectId: run.projectId ?? surface.projectId,
        sessionId: run.sessionId,
        runId: run.id,
        agentPackageId: run.packageRef.id,
        actorRef: run.actorUserId,
        payload: { contextFetchId, contextKey: context.contextKey, ...(context.maxBytes === undefined ? {} : { maxBytes: context.maxBytes }), ...(context.maxItems === undefined ? {} : { maxItems: context.maxItems }), freshness: "run_start" }
      });
      const output = response?.output;
      const timestamp = this.now();
      await this.repositories.contextFetchRecords.upsert({
        id: contextFetchId,
        runId: run.id,
        contextFetchId,
        providerId: context.providerId,
        providerInstallationId: context.providerInstallationId,
        contextKey: context.contextKey,
        requestId: response?.requestId ?? contextFetchId,
        status: response?.status === "ok" || response?.status === "degraded" ? "fetched" : "failed",
        ...(output?.snapshotVersion === undefined ? {} : { snapshotVersion: output.snapshotVersion }),
        ...(output === undefined ? {} : { hash: output.evidence?.hash ?? stableValueHash(output.value) }),
        ...(output?.evidence?.summary === undefined ? {} : { summary: output.evidence.summary }),
        ...(response?.redactionSummary === undefined ? {} : { redactionSummary: { ...response.redactionSummary } }),
        evidencePolicy: output?.evidence?.policy ?? context.evidencePolicy,
        createdAt: timestamp
      });
      if (output !== undefined && (response?.status === "ok" || response?.status === "degraded")) {
        messages.push({ role: "user", content: `Provider context ${context.contextKey}:\n${JSON.stringify({ value: output.value, evidence: output.evidence ?? {} }, null, 2)}`, metadata: { source: "provider_context", providerId: context.providerId, providerInstallationId: context.providerInstallationId, contextKey: context.contextKey, runId: run.id } });
      }
    }
    return messages;
  }

  private async persistSessionHistory({ run, runtimeResult, timestamp }: { readonly run: AgentRunRecord; readonly runtimeResult: RuntimeExecutionResult; readonly timestamp: string }): Promise<void> {
    const session = await this.repositories.agentSessions.get(run.sessionId);
    if (session === undefined) return;
    const messages = [...readSessionMessages(session.metadata)];
    const prompt = extractRunPrompt(run);
    if (prompt.length > 0 && !messages.some((message) => message.metadata?.runId === run.id && message.metadata.source === "run_input")) {
      messages.push({ role: "user", content: prompt, metadata: { source: "run_input", runId: run.id, recordedAt: timestamp } });
    }
    const publicFailureMessage = runtimeResult.failure?.message ?? runtimeResult.error;
    const assistantText = runtimeResult.finalText ?? (publicFailureMessage === undefined ? undefined : `Run failed: ${sanitizeFailureReason(publicFailureMessage)}`);
    if (assistantText !== undefined) {
      messages.push({ role: "assistant", content: assistantText, metadata: { source: "run_result", runId: run.id, recordedAt: timestamp, status: run.status } });
    }
    const updatedMetadata: JsonObject = {
      ...(session.metadata ?? {}),
      messages: messages.slice(-80).map((message) => ({ role: message.role, content: message.content, ...(message.metadata === undefined ? {} : { metadata: message.metadata }) })),
      sessionSummary: {
        ...(readJsonObject(session.metadata, "sessionSummary") ?? {}),
        lastRunId: run.id,
        lastRunStatus: run.status,
        lastProgressPhase: "finalizing",
        lastProgressAt: timestamp,
        updatedAt: timestamp,
        messageCount: Math.min(messages.length, 80)
      }
    };
    await this.repositories.agentSessions.upsert({ ...session, metadata: updatedMetadata, updatedAt: timestamp });
  }

  private async queueForRun(runId: string): Promise<RunQueueRecord | undefined> {
    const queues = await this.repositories.runQueue.list();
    return queues.find((record) => record.runId === runId);
  }

  private async updateQueue(queue: RunQueueRecord): Promise<RunQueueRecord> {
    await this.repositories.runQueue.upsert(queue);
    return queue;
  }

  private async releaseLease(lease: WorkerLeaseRecord, status: WorkerLeaseRecord["status"]): Promise<WorkerLeaseRecord> {
    const released: WorkerLeaseRecord = { ...lease, status, heartbeatAt: this.now() };
    await this.repositories.workerLeases.upsert(released);
    return released;
  }

  private async completeWorkerHeartbeat(lease: WorkerLeaseRecord): Promise<void> {
    const existing = await this.repositories.workerHeartbeats.get(`heartbeat_${lease.workerId}`);
    const updated: WorkerHeartbeatRecord = {
      id: existing?.id ?? `heartbeat_${lease.workerId}`,
      workerId: lease.workerId,
      poolId: lease.poolId,
      status: existing?.status === "draining" || existing?.status === "stopped" ? existing.status : "healthy",
      activeRunIds: (existing?.activeRunIds ?? []).filter((runId) => runId !== lease.runId),
      capacity: { maxConcurrentRuns: 1, availableSlots: 1 },
      observedAt: this.now()
    };
    await this.repositories.workerHeartbeats.upsert(updated);
  }

  private async appendTraceEvent(runId: string, type: string, actor: RunTraceEvent["actor"], timestamp: string, payload: JsonObject): Promise<RunTraceEvent> {
    return this.repositories.traceEvents.append({
      runId,
      type,
      timestamp,
      actor,
      payload,
      redactionLevel: "partial"
    });
  }

  private async persistAudit(record: AuditRecord): Promise<void> {
    await this.repositories.auditRecords.create(record);
  }
}

export class LocalMockRuntimeAdapter implements RuntimeAdapter {
  readonly id = "local-mock-runtime";
  readonly kind: RuntimeAdapterKind = "mock";

  async execute(input: RuntimeExecutionInput): Promise<RuntimeExecutionResult> {
    await input.eventSink.emit(createRuntimeAdapterEvent({ runId: input.runId, type: "message.delta", actor: "runtime", payload: { role: "assistant", content: "Local runtime started deterministic turn." } }));
    const tool = selectLocalRuntimeTool(input.allowedTools);
    let toolResult: RuntimeToolCallResult | undefined;
    if (tool !== undefined) {
      toolResult = await input.toolExecutor.execute({
        runId: input.runId,
        sessionId: input.sessionId,
        packageId: input.packageId,
        workspaceId: input.workspaceId,
        actorUserId: input.actorUserId,
        toolName: tool.name,
        toolVersion: tool.version ?? "unversioned",
        toolCallId: `tool_call_${input.runId}_local_runtime_1`,
        input: createLocalRuntimeToolInput(tool, input),
        runPermissionBoundary: input.runPermissionBoundary,
        ...(input.abortSignal === undefined ? {} : { signal: input.abortSignal })
      });
      if (toolResult.status !== "ok") {
        return { runId: input.runId, status: "failed", error: toolResult.reason ?? toolResult.llmSummary };
      }
    }
    const finalText = toolResult === undefined
      ? `Local runtime completed run ${input.runId} without a tool call.`
      : `Local runtime completed run ${input.runId} after ${toolResult.llmSummary}`;
    await input.eventSink.emit(createRuntimeAdapterEvent({ runId: input.runId, type: "message.completed", actor: "runtime", payload: { role: "assistant", content: finalText } }));
    return {
      runId: input.runId,
      status: "completed",
      finalText,
      usage: { inputTokens: input.prompt.length, outputTokens: finalText.length, totalTokens: input.prompt.length + finalText.length }
    };
  }

  async health(): Promise<RuntimeAdapterHealth> {
    return { id: this.id, healthy: true, metadata: { deterministic: true, toolBoundary: "RuntimeToolExecutor" } };
  }
}

class RepositoryRuntimeEventSink implements RuntimeEventSink {
  private lastPublicProgressAt = 0;
  private lastPublicProgressPhase: PublicRunProgressPhase | undefined;

  constructor(
    private readonly repositories: WaggleRepositories,
    private readonly runId: string,
    private readonly now: () => string,
    private readonly onProgress: () => void
  ) {}

  async emit(event: RunTraceEvent): Promise<void> {
    const run = await this.repositories.agentRuns.get(this.runId);
    if (run !== undefined && isTerminalStatus(run.status)) return;
    await this.repositories.traceEvents.append({
      runId: this.runId,
      type: event.type,
      timestamp: this.now(),
      actor: event.actor,
      payload: event.payload,
      redactionLevel: event.redactionLevel
    });
    this.onProgress();
    await this.emitPublicProgress(event);
  }

  private async emitPublicProgress(event: RunTraceEvent): Promise<void> {
    if (event.type === "run.progress") return;
    const phase = publicProgressPhase(event.type);
    const timestamp = this.now();
    const observedAt = Date.parse(timestamp);
    const phaseChanged = phase !== this.lastPublicProgressPhase;
    if (!phaseChanged && Number.isFinite(observedAt) && observedAt - this.lastPublicProgressAt < publicProgressIntervalMs) return;
    await this.repositories.traceEvents.append({
      runId: this.runId,
      type: "run.progress",
      timestamp,
      actor: "runtime",
      payload: { phase, lastProgressAt: timestamp },
      redactionLevel: "full"
    });
    this.lastPublicProgressPhase = phase;
    this.lastPublicProgressAt = Number.isFinite(observedAt) ? observedAt : Date.now();
  }
}

type PublicRunProgressPhase = "model" | "tool" | "waiting_for_confirmation";

const publicProgressIntervalMs = 15_000;

function publicProgressPhase(eventType: string): PublicRunProgressPhase {
  if (eventType.includes("confirmation")) return "waiting_for_confirmation";
  if (eventType.startsWith("tool.")) return "tool";
  return "model";
}

function compareQueueRecords(left: RunQueueRecord, right: RunQueueRecord): number {
  if (left.priority !== right.priority) {
    return right.priority - left.priority;
  }
  return left.availableAt.localeCompare(right.availableAt);
}

function completeRunInput(input: CompleteRunInputBuilder): CompleteRunInput {
  return {
    run: input.run,
    queue: input.queue,
    lease: input.lease,
    runtimeResult: input.runtimeResult,
    ...(input.terminalOverride === undefined ? {} : { terminalOverride: input.terminalOverride }),
    ...(input.leaseCompletionStatus === undefined ? {} : { leaseCompletionStatus: input.leaseCompletionStatus })
  };
}

function createWorkerHeartbeat(input: { readonly workerId: string; readonly poolId: string; readonly runId: string; readonly timestamp: string }): WorkerHeartbeatRecord {
  return {
    id: `heartbeat_${input.workerId}`,
    workerId: input.workerId,
    poolId: input.poolId,
    status: "healthy",
    activeRunIds: [input.runId],
    capacity: { maxConcurrentRuns: 1, availableSlots: 0 },
    observedAt: input.timestamp
  };
}

function runtimeFailureResult(runId: string, error: unknown): RuntimeExecutionResult {
  const failure = classifyModelRuntimeFailure(error);
  return { runId, status: "failed", failure, error: failure.message };
}

function createResultSummary(result: RuntimeExecutionResult): JsonObject {
  return {
    runtimeStatus: result.status,
    ...(result.finalText === undefined ? {} : { finalText: result.finalText }),
    ...(result.failure === undefined ? {} : { failure: { ...result.failure } }),
    ...((result.failure?.message ?? result.error) === undefined ? {} : { error: sanitizeFailureReason(result.failure?.message ?? result.error ?? "") }),
    ...(result.usage === undefined ? {} : { usage: { ...result.usage } })
  };
}

function createTerminalTracePayload(result: RuntimeExecutionResult, lease: WorkerLeaseRecord): JsonObject {
  const failure = result.status === "failed" ? runtimeFailureFor(result) : undefined;
  return {
    ...createResultSummary(result),
    ...(failure === undefined ? {} : {
      code: failure.code,
      category: failure.category,
      reason: failure.reason,
      message: failure.reason,
      retryable: failure.retryable,
      ...(failure.upstreamStatus === undefined ? {} : { upstreamStatus: failure.upstreamStatus }),
      ...(failure.providerCode === undefined ? {} : { providerCode: failure.providerCode })
    }),
    workerId: lease.workerId,
    leaseId: lease.id,
    leaseStatus: lease.status
  };
}

function terminalQueueStatus(status: RunStatus): RunQueueRecord["status"] {
  return status === "succeeded" ? "completed" : status === "failed" || status === "cancelled" || status === "expired" ? status : "failed";
}

function terminalTraceEventType(status: RunStatus): string {
  if (status === "succeeded") return "run.succeeded";
  if (status === "cancelled") return "run.cancelled";
  if (status === "expired") return "run.expired";
  return "run.failed";
}

function terminalFailureFor(status: RunStatus, runtimeResult: RuntimeExecutionResult): Pick<AgentRunRecord, "failure"> | Record<string, never> {
  if (status === "failed") return { failure: runtimeFailureFor(runtimeResult) };
  if (status === "cancelled") return { failure: { code: "run_cancelled", category: "cancelled", reason: sanitizeFailureReason(runtimeResult.error ?? "runtime_cancelled"), retryable: false } };
  if (status === "expired") return { failure: { code: "run_expired", category: "expired", reason: sanitizeFailureReason(runtimeResult.error ?? "run_timeout_expired"), retryable: true } };
  return {};
}

function runtimeFailureFor(runtimeResult: RuntimeExecutionResult): NonNullable<AgentRunRecord["failure"]> {
  if (runtimeResult.failure !== undefined) {
    return {
      code: runtimeResult.failure.code,
      category: runtimeResult.failure.category,
      reason: runtimeResult.failure.message,
      retryable: runtimeResult.failure.retryable,
      ...(runtimeResult.failure.upstreamStatus === undefined ? {} : { upstreamStatus: runtimeResult.failure.upstreamStatus }),
      ...(runtimeResult.failure.providerCode === undefined ? {} : { providerCode: runtimeResult.failure.providerCode })
    };
  }
  return {
    code: "runtime_failed",
    category: "runtime",
    reason: sanitizeFailureReason(runtimeResult.error ?? "Runtime execution failed."),
    retryable: false
  };
}

function extractRunPrompt(run: AgentRunRecord): string {
  const input = isJsonObject(run.metadata?.input) ? run.metadata.input : undefined;
  if (typeof input?.message === "string") {
    return input.message;
  }
  if (typeof input?.query === "string") {
    return input.query;
  }
  if (typeof input?.task === "string") {
    return input.task;
  }
  return run.inputRef;
}

function resolveRuntimeModelSelection(runModel: ModelSelection | undefined, defaultModel: ModelSelection): ModelSelection {
  const selected = runModel ?? defaultModel;
  return {
    providerId: selected.providerId,
    model: selected.model,
    ...(selected.providerKind === undefined ? {} : { providerKind: selected.providerKind }),
    ...(selected.baseUrl === undefined ? {} : { baseUrl: selected.baseUrl }),
    ...(selected.credentialRef === undefined ? {} : { credentialRef: selected.credentialRef }),
    ...(selected.thinkingLevel === undefined ? {} : { thinkingLevel: selected.thinkingLevel })
  };
}

function createSystemPrompt(manifest: AgentPackageManifest): string {
  const instructions = manifest.profile.instructions ?? [];
  return [manifest.profile.role, manifest.profile.mission, ...instructions].filter((value) => value.length > 0).join("\n");
}

function createPackageBundle(manifest: AgentPackageManifest): JsonObject {
  return {
    packageId: manifest.packageId,
    version: manifest.version,
    displayName: manifest.displayName,
    packageKind: manifest.packageKind ?? "agent",
    runtime: {
      adapter: manifest.runtime.adapter ?? manifest.runtime.preferredAdapter,
      preferredAdapter: manifest.runtime.preferredAdapter,
      workerProfile: manifest.runtime.workerProfile ?? "product_api"
    }
  };
}

function selectLocalRuntimeTool(tools: readonly ToolDefinition[]): ToolDefinition | undefined {
  return tools.find((tool) => tool.name === "sample.read") ?? tools.find((tool) => tool.name === "waggle.memory.recall");
}

function createLocalRuntimeToolInput(tool: ToolDefinition, input: RuntimeExecutionInput): JsonObject {
  if (tool.name === "sample.read") {
    return { query: input.prompt.length > 0 ? input.prompt : input.runId, limit: 5 };
  }
  if (tool.name === "waggle.memory.recall") {
    return { query: input.prompt.length > 0 ? input.prompt : input.runId, scope: "session" };
  }
  return {};
}

function readSessionMessages(metadata: JsonObject | undefined): readonly RuntimeMessage[] {
  const messages = metadata?.messages;
  if (!Array.isArray(messages)) return [];
  return messages.flatMap((message): RuntimeMessage[] => {
    if (!isJsonObject(message)) return [];
    const role = message.role;
    const content = message.content;
    if ((role !== "system" && role !== "user" && role !== "assistant" && role !== "tool") || typeof content !== "string" || content.length === 0) return [];
    const metadataValue = isJsonObject(message.metadata) ? message.metadata : undefined;
    return [{ role, content, ...(metadataValue === undefined ? {} : { metadata: metadataValue }) }];
  });
}

function readJsonObject(value: unknown, key: string): JsonObject | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return isJsonObject(found) ? found : undefined;
}

function readString(value: unknown, key: string): string | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function stringifyContext(value: JsonObject): string {
  return JSON.stringify(value, (_key, found) => typeof found === "string" ? sanitizeFailureReason(found) : found, 2);
}

function stableValueHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function safeContextId(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]+/g, "_").slice(0, 80);
}

function toolCallSummary(toolCall: { readonly toolName: string; readonly status: string; readonly output?: JsonObject }): string {
  const output = toolCall.output === undefined ? "" : ` output=${stringifyContext(toolCall.output)}`;
  return `- ${toolCall.toolName}: ${toolCall.status}${output}`;
}

function createRuntimeAdapterEvent(input: { readonly runId: string; readonly type: string; readonly actor: RunTraceEvent["actor"]; readonly payload: JsonObject }): RunTraceEvent {
  return {
    id: `runtime_event_${input.runId}_${input.type}`,
    runId: input.runId,
    type: input.type,
    sequence: 0,
    timestamp: new Date(0).toISOString(),
    actor: input.actor,
    payload: input.payload,
    redactionLevel: "partial"
  };
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTerminalStatus(status: RunStatus): boolean {
  return status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired";
}

function sanitizeFailureReason(reason: string): string {
  return reason.replace(/(token|secret|password|key)=([^\s]+)/gi, "$1=[redacted]");
}
