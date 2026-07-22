import { randomUUID } from "node:crypto";
import type { AgentRunRecord, JsonObject, ProviderInstallation, ResolvedToolCapability, RuntimeToolCallInput, RuntimeToolCallResult, RuntimeToolExecutor, RunProviderSurface, RunTraceEvent, ToolDefinition, ToolFailure } from "@crewbeelab/waggle-protocol";
import { scheduleDurableCallbackEvent } from "../events/durable-callbacks.js";
import { evaluateToolCall } from "../permissions/permission-guard.js";
import { isJsonRecord } from "../json/json-contract.js";
import { ProviderHttpClient, providerCredentialResolverFromEnv } from "../product-integration/provider-http-client.js";
import { isToolAllowedByProductIntegration } from "../product-integration/product-integration-validation.js";
import type { AuditRecord, IdempotencyKeyRecord, PermissionDecisionRecord, ToolCallRecord, WaggleRepositories } from "../storage/repositories.js";
import { WorkspaceToolService } from "../workspaces/workspace-tools.js";
import { ProductToolProviderCallError, normalizeProductToolProviderError, type ProductToolProviderCallInput, type ProductToolProviderCallResult, type ProductToolProviderClient } from "./product-tool-provider-client.js";
import { createBusinessEffectProposalPayload, createToolIdempotencyComparableRequest, detailsToJsonObject, readIdempotencyKey, redactJsonObject, stableHash, toolCallIdempotencyRecordId, toolDefinitionRequiresIdempotency, validateJsonSchema } from "./runtime-tool-executor-helpers.js";

export const runtimeToolExecutorPipeline = [
  "validate runtime tool execution envelope",
  "evaluate Permission Guard",
  "validate RunPermissionBoundary and resource scope",
  "validate tool input schema",
  "check idempotency and rate limit",
  "invoke Waggle Tool Proxy",
  "redact tool output for model",
  "write trace and audit events",
  "return PI-safe result"
] as const;

export const runtimeToolExecutorBoundaries = {
  finalPermissionDecisionOwner: "waggle_permission_guard",
  directProductApiFromRuntimeAdapter: false,
  directDatabaseAccessFromRuntimeAdapter: false,
  returnsRawToolOutputToModel: false
} as const;

export { HttpProductToolProviderClient, ProductToolProviderCallError, normalizeProductToolProviderError } from "./product-tool-provider-client.js";
export type { HttpProductToolProviderClientOptions, ProductToolProviderCallInput, ProductToolProviderCallResult, ProductToolProviderClient, ProductToolProviderFetch, ProductToolProviderFetchInit, ProductToolProviderFetchResponse } from "./product-tool-provider-client.js";

export interface RuntimeToolExecutorRepositories extends Pick<WaggleRepositories, "agentRuns" | "productIntegrations" | "providerInstallations" | "toolDefinitions" | "runProviderSurfaces" | "providerInvocationRecords" | "toolCalls" | "permissionDecisions" | "traceEvents" | "auditRecords" | "idempotencyKeys" | "workspaces" | "runWorkspaceViews" | "workspaceDiffSnapshots" | "workspaceFileOperations" | "outboxEvents" | "callbackDeliveries"> {}

interface ResolvedRunProviderTool {
  readonly surface: RunProviderSurface;
  readonly resolvedTool: ResolvedToolCapability;
  readonly installation: ProviderInstallation;
}

function findRuntimeToolCallScopeMismatches(input: RuntimeToolCallInput, run: AgentRunRecord): readonly string[] {
  const mismatches: string[] = [];
  if (input.sessionId !== run.sessionId) mismatches.push("input.sessionId");
  if (input.packageId !== run.packageRef.id) mismatches.push("input.packageId");
  if (input.workspaceId !== run.workspaceId) mismatches.push("input.workspaceId");
  if (input.actorUserId !== run.actorUserId) mismatches.push("input.actorUserId");
  if (input.runPermissionBoundary.runId !== run.id) mismatches.push("runPermissionBoundary.runId");
  if (input.runPermissionBoundary.sessionId !== run.sessionId) mismatches.push("runPermissionBoundary.sessionId");
  if (input.runPermissionBoundary.packageId !== run.packageRef.id) mismatches.push("runPermissionBoundary.packageId");
  if (input.runPermissionBoundary.productId !== run.productId) mismatches.push("runPermissionBoundary.productId");
  if (input.runPermissionBoundary.workspaceId !== run.workspaceId) mismatches.push("runPermissionBoundary.workspaceId");
  if (input.runPermissionBoundary.actorUserId !== run.actorUserId) mismatches.push("runPermissionBoundary.actorUserId");
  return mismatches;
}

function evaluateRuntimeToolCallingAgent(input: RuntimeToolCallInput): { readonly reason: string; readonly details: JsonObject } | undefined {
  const boundary = input.runPermissionBoundary;
  const callingAgentId = input.callingAgentId ?? boundary.rootAgentId;
  if (boundary.rootAgentId === undefined || callingAgentId === undefined) return undefined;
  if (boundary.allowedAgentIds !== undefined && !boundary.allowedAgentIds.includes(callingAgentId)) {
    return { reason: "agent_delegation_forbidden", details: { callingAgentId, allowedAgentIds: boundary.allowedAgentIds } };
  }
  const agentRules = boundary.agentRules?.[callingAgentId];
  if (agentRules?.deniedTools?.includes(input.toolName) === true) return { reason: "agent_tool_forbidden", details: { callingAgentId, toolName: input.toolName, rule: "deniedTools" } };
  if (agentRules?.allowedTools !== undefined && !agentRules.allowedTools.includes(input.toolName)) return { reason: "agent_tool_forbidden", details: { callingAgentId, toolName: input.toolName, rule: "allowedTools" } };
  return undefined;
}

export class DeterministicProductToolProviderClient implements ProductToolProviderClient {
  async call(input: ProductToolProviderCallInput): Promise<ProductToolProviderCallResult> {
    if (input.toolDefinition.name === "sample.read") {
      return { output: { matches: [], query: typeof input.input.query === "string" ? input.input.query : "" } };
    }
    if (input.toolDefinition.name === "sample.propose") {
      return { output: { proposalId: `proposal_${stableHash({ toolCallId: input.toolCallId }).slice(7, 19)}`, status: "requires_confirmation" } };
    }
    if (input.toolDefinition.name === "waggle.memory.recall") {
      return { output: { memories: [] } };
    }
    if (input.toolDefinition.name === "waggle.event.emit") {
      return { output: { eventId: `evt_${stableHash({ toolCallId: input.toolCallId }).slice(7, 19)}` } };
    }
    return { output: { ok: true, toolName: input.toolDefinition.name, toolCallId: input.toolCallId } };
  }
}

export class WaggleRuntimeToolExecutor implements RuntimeToolExecutor {
  constructor(
    private readonly repositories: RuntimeToolExecutorRepositories,
    private readonly productToolProvider: ProductToolProviderClient = new DeterministicProductToolProviderClient(),
    private readonly now: () => string = () => new Date().toISOString()
  ) {}

  async execute(input: RuntimeToolCallInput): Promise<RuntimeToolCallResult> {
    let timestamp = this.now();
    const toolCallId = input.toolCallId ?? input.runtimeToolCallId ?? `tool_call_${randomUUID()}`;
    const run = await this.repositories.agentRuns.get(input.runId);
    if (run === undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "run_not_found", details: { runId: input.runId } });
    }
    const inputPreview = isJsonRecord(input.input) ? input.input : {};
    const inputFingerprint = stableHash({ toolName: input.toolName, input: redactJsonObject(inputPreview) });
    const startedTrace = await this.appendTraceEvent(input.runId, "tool.call.started", "tool", timestamp, { toolCallId, toolName: input.toolName, input: redactJsonObject(inputPreview), inputFingerprint }, `trace_tool_started_${toolCallId}`);
    const repeatedFailure = await this.findRepeatedToolFailure(input.runId, input.toolName, inputFingerprint);
    if (repeatedFailure !== undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "tool_loop_guard_triggered", details: { inputFingerprint, repeatedFailureCode: repeatedFailure.code, repeatCount: repeatedFailure.count } });
    }

    const scopeMismatches = findRuntimeToolCallScopeMismatches(input, run);
    if (scopeMismatches.length > 0) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "runtime_tool_call_scope_mismatch", details: { mismatches: scopeMismatches } });
    }

    const agentDecision = evaluateRuntimeToolCallingAgent(input);
    if (agentDecision !== undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: agentDecision.reason, details: agentDecision.details });
    }

    const toolDefinition = await this.repositories.toolDefinitions.get(input.toolName);
    const decision = evaluateToolCall({
      runPermissionBoundary: input.runPermissionBoundary,
      ...(toolDefinition === undefined ? {} : { toolDefinition }),
      request: {
        toolName: input.toolName,
        packageId: input.packageId,
        sessionId: input.sessionId,
        workspaceId: input.workspaceId
      },
      now: timestamp
    });

    if (decision.decision === "deny") {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: decision.reason, details: decision.details });
    }

    if (toolDefinition === undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "unknown_tool_definition", details: { toolName: input.toolName } });
    }

    const providerSurfaceDecision = await this.evaluateRunProviderSurface(input, toolDefinition);
    if (providerSurfaceDecision !== undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: providerSurfaceDecision.reason, details: providerSurfaceDecision.details });
    }

    const resolvedProviderTool = await this.resolvedRunProviderTool(input, toolDefinition);
    if (resolvedProviderTool === undefined && toolDefinition.implementationType !== "waggle_builtin") {
      const productIntegration = await this.repositories.productIntegrations.get(run.productId);
      if (productIntegration === undefined) {
        return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "product_integration_not_found", details: { productId: run.productId } });
      }
      if (productIntegration.status === "disabled") {
        return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "product_integration_disabled", details: { productId: run.productId } });
      }
      if (!isToolAllowedByProductIntegration(toolDefinition.name, productIntegration.manifest)) {
        return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "tool_outside_product_integration_namespace", details: { toolName: toolDefinition.name, productId: run.productId } });
      }
    }

    const inputObject = isJsonRecord(input.input) ? input.input : undefined;
    if (inputObject === undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "invalid_tool_input", details: { toolName: input.toolName, schemaErrors: ["tool input must be a JSON object"] } });
    }

    const inputSchemaErrors = validateJsonSchema(inputObject, toolDefinition.inputSchema, "input");
    if (inputSchemaErrors.length > 0) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "tool_input_schema_invalid", details: { toolName: input.toolName, schemaErrors: inputSchemaErrors } });
    }

    const idempotencyKey = readIdempotencyKey(inputObject);
    const idempotencyResult = await this.checkIdempotency({ input, toolDefinition, toolCallId, timestamp, inputObject, ...(idempotencyKey === undefined ? {} : { idempotencyKey }) });
    if (idempotencyResult !== undefined) {
      return idempotencyResult;
    }

    await this.persistPermissionDecision({ input, toolCallId, timestamp, decision: decision.decision, reason: decision.reason, details: decision.details });

    if (decision.decision === "ask") {
      const toolCall = await this.persistToolCall({ input, toolCallId, timestamp, status: "allowed", inputObject });
      const proposal = createBusinessEffectProposalPayload({ input, toolCallId, timestamp, inputObject, reason: decision.reason });
      await this.appendTraceEvent(input.runId, "artifact.created", "permission_guard", timestamp, {
        toolCallId,
        toolName: input.toolName,
        artifactKind: "business_effect_proposal",
        businessEffectProposal: proposal
      });
      const trace = await this.appendTraceEvent(input.runId, "run.waiting_for_confirmation", "permission_guard", timestamp, {
        toolCallId,
        toolName: input.toolName,
        runPermissionBoundaryId: input.runPermissionBoundary.boundaryId,
        reason: decision.reason,
        proposalId: proposal.id
      });
      const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.ask", details: { reason: decision.reason, toolCallRecordId: toolCall.id, proposalId: proposal.id } });
      await this.scheduleProviderConfirmationCallbacks({ run, input, toolCallId, timestamp, proposal });
      return {
        status: "ask",
        reason: decision.reason,
        auditRef: audit.id,
        traceRef: trace.id,
        llmSummary: "Tool call requires product-owned confirmation before execution.",
        redactedDetails: { toolName: input.toolName, decision: "ask", reason: decision.reason },
        terminateTurn: true
      };
    }

    let providerResult: ProductToolProviderCallResult;
    try {
      const workspaceTools = new WorkspaceToolService({ repositories: this.repositories, now: this.now });
      let workspaceResult = await workspaceTools.execute({ run, toolCallId, toolName: input.toolName, input: inputObject });
      if (workspaceResult !== undefined && isWorkspaceDenied(workspaceResult.output)) {
        return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: readStringProperty(workspaceResult.output, "reason") ?? "workspace_tool_denied", details: workspaceResult.output });
      }
      if (workspaceResult !== undefined && workspaceToolFailure(workspaceResult.output) !== undefined) {
        return this.persistFailedToolCall({ input, toolCallId, timestamp, inputObject, reason: workspaceToolFailure(workspaceResult.output) ?? "workspace_tool_failed", output: workspaceResult.output });
      }
      if (workspaceResult !== undefined && requiresWorkspaceConfirmation(workspaceResult.output)) {
        const confirmation = await this.waitForWorkspaceConfirmation({
          input,
          run,
          toolCallId,
          inputObject,
          reason: readStringProperty(workspaceResult.output, "reason") ?? "workspace_confirmation_required",
          workspaceOutput: workspaceResult.output
        });
        timestamp = this.now();
        if (confirmation.decision === "rejected") {
          await this.persistToolCall({ input, toolCallId, timestamp, status: "denied", inputObject, output: confirmation.output });
          const trace = await this.appendTraceEvent(input.runId, "tool.call.denied", "permission_guard", timestamp, {
            toolCallId,
            toolName: input.toolName,
            confirmationId: confirmation.confirmationId,
            reason: confirmation.reason,
            output: confirmation.output
          });
          const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.confirmation_denied", details: { confirmationId: confirmation.confirmationId, reason: confirmation.reason } });
          return {
            status: "deny",
            reason: confirmation.reason,
            output: confirmation.output,
            auditRef: audit.id,
            traceRef: trace.id,
            llmSummary: `Tool ${input.toolName} was denied by confirmation.`,
            redactedDetails: { toolName: input.toolName, confirmationId: confirmation.confirmationId, reason: confirmation.reason }
          };
        }
        workspaceResult = await workspaceTools.execute({
          run,
          toolCallId,
          toolName: input.toolName,
          input: inputObject,
          confirmationGrant: { confirmationId: confirmation.confirmationId, toolCallId }
        });
        if (workspaceResult !== undefined && isWorkspaceDenied(workspaceResult.output)) {
          return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: readStringProperty(workspaceResult.output, "reason") ?? "workspace_tool_denied", details: workspaceResult.output });
        }
        if (workspaceResult !== undefined && workspaceToolFailure(workspaceResult.output) !== undefined) {
          return this.persistFailedToolCall({ input, toolCallId, timestamp, inputObject, reason: workspaceToolFailure(workspaceResult.output) ?? "workspace_tool_failed", output: workspaceResult.output });
        }
      }
      providerResult = workspaceResult ?? (resolvedProviderTool === undefined ? await this.productToolProvider.call({
          productId: run.productId,
          runId: input.runId,
          sessionId: run.sessionId,
          workspaceId: run.workspaceId,
          actorUserId: run.actorUserId,
          toolCallId,
          toolDefinition,
          input: inputObject,
          ...(input.signal === undefined ? {} : { signal: input.signal }),
          ...(idempotencyKey === undefined ? {} : { idempotencyKey })
        }) : await this.invokeRunProviderTool({ input, run, toolCallId, timestamp, inputObject, toolDefinition, resolvedProviderTool, ...(idempotencyKey === undefined ? {} : { idempotencyKey }) }));
    } catch (error) {
      const normalized = normalizeProductToolProviderError(error);
      await this.persistToolCall({ input, toolCallId, timestamp, status: "failed", inputObject });
      const failure = classifyToolFailure(normalized.reason, inputFingerprint);
      const trace = await this.appendTraceEvent(input.runId, "tool.call.failed", "tool", timestamp, { toolCallId, toolName: input.toolName, reason: normalized.reason, failure, inputFingerprint, ...(normalized.statusCode === undefined ? {} : { statusCode: normalized.statusCode }) });
      const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.failed", details: { reason: normalized.reason, ...(normalized.statusCode === undefined ? {} : { statusCode: normalized.statusCode }) } });
      return { status: "error", reason: normalized.reason, failure, auditRef: audit.id, traceRef: trace.id, llmSummary: "Product Tool Provider call failed before returning validated output.", redactedDetails: { toolName: input.toolName, reason: normalized.reason } };
    }
    const outputSchemaErrors = validateJsonSchema(providerResult.output, toolDefinition.outputSchema, "output");
    if (outputSchemaErrors.length > 0) {
      await this.persistToolCall({ input, toolCallId, timestamp, status: "failed", inputObject, output: providerResult.output });
      const failure = classifyToolFailure("tool_output_schema_invalid", inputFingerprint);
      const trace = await this.appendTraceEvent(input.runId, "tool.call.failed", "tool", timestamp, { toolCallId, toolName: input.toolName, schemaErrors: outputSchemaErrors, failure, inputFingerprint });
      const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.failed", details: { reason: "tool_output_schema_invalid", schemaErrors: outputSchemaErrors } });
      return { status: "error", reason: "tool_output_schema_invalid", failure, auditRef: audit.id, traceRef: trace.id, llmSummary: "Tool output failed schema validation.", redactedDetails: { toolName: input.toolName, schemaErrors: outputSchemaErrors } };
    }

    await this.persistToolCall({ input, toolCallId, timestamp, status: "executed", inputObject, output: providerResult.output });
    await this.persistProviderInvocationRecord({ input, toolCallId, timestamp, toolDefinition, inputObject, output: providerResult.output, status: "executed" });
    const completedTrace = await this.appendTraceEvent(input.runId, "tool.call.completed", "tool", timestamp, { toolCallId, toolName: input.toolName, output: redactJsonObject(providerResult.output), startedTraceRef: startedTrace.id });
    const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.executed", details: { toolName: input.toolName, idempotencyRequired: toolDefinitionRequiresIdempotency(toolDefinition), productCredentialInjected: true } });
    await this.persistIdempotencyCompletion({ input, toolCallId, timestamp, inputObject, ...(idempotencyKey === undefined ? {} : { idempotencyKey }) });

    return {
      status: "ok",
      output: redactJsonObject(providerResult.output),
      auditRef: audit.id,
      traceRef: completedTrace.id,
      llmSummary: `Tool ${input.toolName} executed through Waggle Tool Proxy.`,
      redactedDetails: { toolName: input.toolName, output: redactJsonObject(providerResult.output) }
    };
  }

  private async waitForWorkspaceConfirmation(input: { readonly input: RuntimeToolCallInput; readonly run: AgentRunRecord; readonly toolCallId: string; readonly inputObject: JsonObject; readonly reason: string; readonly workspaceOutput: JsonObject }): Promise<{ readonly confirmationId: string; readonly decision: "confirmed" | "rejected"; readonly reason: string; readonly output: JsonObject }> {
    const timestamp = this.now();
    const confirmationId = `confirmation_${stableHash({ runId: input.run.id, toolCallId: input.toolCallId }).slice(7, 23)}`;
    const command = readStringProperty(input.inputObject, "command");
    const diffId = readStringProperty(input.workspaceOutput, "diffRef");
    const fileModification = readStringProperty(input.workspaceOutput, "confirmationKind") === "file_modification";
    const requiredPayload: JsonObject = {
      confirmationId,
      kind: input.input.toolName === "shell.exec" ? "shell_command" : fileModification ? "file_modification" : "tool_permission",
      owner: "waggle",
      title: input.input.toolName === "shell.exec" ? "Approve shell command?" : fileModification ? "Approve file changes?" : `Approve ${input.input.toolName}?`,
      reason: input.reason,
      riskLevel: fileModification ? "high" : "medium",
      toolCallId: input.toolCallId,
      toolName: input.input.toolName,
      runPermissionBoundaryId: input.input.runPermissionBoundary.boundaryId,
      ...(command === undefined ? {} : { commandPreview: command, target: command }),
      ...(diffId === undefined ? {} : { diffRef: { diffId } }),
      requiredReview: input.input.toolName === "shell.exec" ? "command" : fileModification ? "diff" : "none",
      allowedDecisions: ["approve_once", "deny"]
    };

    await this.persistToolCall({ input: input.input, toolCallId: input.toolCallId, timestamp, status: "allowed", inputObject: input.inputObject });
    await this.persistPermissionDecision({ input: input.input, toolCallId: input.toolCallId, timestamp, decision: "ask", reason: input.reason, details: { confirmationId, policyLayer: "workspace" } });
    await this.appendTraceEvent(input.run.id, "confirmation.required", "permission_guard", timestamp, requiredPayload);
    const waitingTrace = await this.appendTraceEvent(input.run.id, "run.waiting_for_confirmation", "permission_guard", timestamp, requiredPayload);
    const currentRun = await this.repositories.agentRuns.get(input.run.id);
    if (currentRun !== undefined) {
      await this.repositories.agentRuns.upsert({ ...currentRun, status: "waiting_for_confirmation", updatedAt: timestamp });
    }
    const audit = await this.persistAudit({ input: input.input, toolCallId: input.toolCallId, timestamp, action: "tool_call.confirmation_required", details: requiredPayload });
    await scheduleDurableCallbackEvent(this.repositories, {
      aggregateType: "confirmation",
      aggregateId: confirmationId,
      productId: input.run.productId,
      runId: input.run.id,
      eventType: "confirmation.required",
      payload: requiredPayload,
      now: timestamp
    });

    const recorded = await this.waitForRecordedConfirmation(input.run.id, confirmationId, input.input.signal);
    const resolvedAt = this.now();
    const approved = recorded.decision === "confirmed";
    const reason = approved ? "confirmation_approved_once" : "confirmation_denied";
    await this.persistPermissionDecision({ input: input.input, toolCallId: input.toolCallId, timestamp: resolvedAt, decision: approved ? "allow" : "deny", reason, details: { confirmationId, confirmedBy: recorded.confirmedBy } });
    await this.appendTraceEvent(input.run.id, "confirmation.resolved", "permission_guard", resolvedAt, {
      confirmationId,
      toolCallId: input.toolCallId,
      decision: recorded.decision,
      confirmedBy: recorded.confirmedBy,
      requiredTraceRef: waitingTrace.id,
      auditRef: audit.id
    });
    const resumedRun = await this.repositories.agentRuns.get(input.run.id);
    if (resumedRun !== undefined && resumedRun.status === "waiting_for_confirmation") {
      await this.repositories.agentRuns.upsert({ ...resumedRun, status: "running", updatedAt: resolvedAt });
    }
    return {
      confirmationId,
      decision: approved ? "confirmed" : "rejected",
      reason,
      output: { ok: false, denied: !approved, requiresConfirmation: false, confirmationId, decision: recorded.decision, reason }
    };
  }

  private async waitForRecordedConfirmation(runId: string, confirmationId: string, signal?: AbortSignal): Promise<{ readonly decision: "confirmed" | "rejected"; readonly confirmedBy: string }> {
    while (true) {
      if (signal?.aborted === true) throw signal.reason ?? new Error("tool_confirmation_wait_aborted");
      const events = await this.repositories.traceEvents.query({ runIds: [runId], types: ["confirmation.recorded"] });
      const recorded = events
        .filter((event) => readStringProperty(event.payload, "proposalId") === confirmationId || readStringProperty(event.payload, "confirmationId") === confirmationId)
        .sort((left, right) => right.sequence - left.sequence)[0];
      const decision = recorded === undefined ? undefined : readStringProperty(recorded.payload, "decision");
      if (decision === "confirmed" || decision === "rejected" || decision === "expired" || decision === "edited") {
        return { decision: decision === "confirmed" ? "confirmed" : "rejected", confirmedBy: readStringProperty(recorded?.payload, "confirmedBy") ?? "waggle-client" };
      }
      await waitForConfirmationPoll(signal);
    }
  }

  private async evaluateRunProviderSurface(input: RuntimeToolCallInput, toolDefinition: ToolDefinition): Promise<{ readonly reason: string; readonly details: Readonly<Record<string, unknown>> } | undefined> {
    const providerRules = input.runPermissionBoundary.providerRules;
    const isProviderTool = toolDefinition.implementationType === "product_provider" || (typeof toolDefinition.providerRef === "string" && !toolDefinition.providerRef.startsWith("waggle."));
    if (!isProviderTool) return undefined;
    if (providerRules === undefined) return { reason: "run_provider_surface_missing", details: { toolName: input.toolName } };
    if (!providerRules.allowedTools.includes(input.toolName)) return { reason: "tool_not_in_run_provider_surface", details: { toolName: input.toolName, runProviderSurfaceId: providerRules.runProviderSurfaceId } };
    const surface = await this.repositories.runProviderSurfaces.get(providerRules.runProviderSurfaceId);
    if (surface === undefined) return { reason: "run_provider_surface_not_found", details: { runProviderSurfaceId: providerRules.runProviderSurfaceId } };
    if (new Date(surface.expiresAt).getTime() <= new Date(this.now()).getTime()) return { reason: "run_provider_surface_expired", details: { runProviderSurfaceId: surface.id, expiresAt: surface.expiresAt } };
    if (!surface.tools.some((tool) => tool.toolName === input.toolName && tool.agentCallable)) return { reason: "tool_not_in_run_provider_surface", details: { toolName: input.toolName, runProviderSurfaceId: surface.id } };
    return undefined;
  }

  private async resolvedRunProviderTool(input: RuntimeToolCallInput, toolDefinition: ToolDefinition): Promise<ResolvedRunProviderTool | undefined> {
    const providerRules = input.runPermissionBoundary.providerRules;
    const isProviderTool = toolDefinition.implementationType === "product_provider" || (typeof toolDefinition.providerRef === "string" && !toolDefinition.providerRef.startsWith("waggle."));
    if (!isProviderTool || providerRules === undefined || !providerRules.allowedTools.includes(input.toolName)) return undefined;
    const surface = await this.repositories.runProviderSurfaces.get(providerRules.runProviderSurfaceId);
    const resolvedTool = surface?.tools.find((tool) => tool.toolName === input.toolName && tool.agentCallable);
    if (surface === undefined || resolvedTool === undefined) return undefined;
    const installation = await this.repositories.providerInstallations.get(resolvedTool.providerInstallationId);
    if (installation === undefined || installation.status !== "active") throw new ProductToolProviderCallError("provider_installation_not_active");
    return { surface, resolvedTool, installation };
  }

  private async invokeRunProviderTool(input: { readonly input: RuntimeToolCallInput; readonly run: AgentRunRecord; readonly toolCallId: string; readonly timestamp: string; readonly inputObject: JsonObject; readonly toolDefinition: ToolDefinition; readonly resolvedProviderTool: ResolvedRunProviderTool; readonly idempotencyKey?: string }): Promise<ProductToolProviderCallResult> {
    const response = await new ProviderHttpClient({ now: this.now, credentialResolver: providerCredentialResolverFromEnv }).invokeTool({
      installation: input.resolvedProviderTool.installation,
      projectId: input.run.projectId ?? input.resolvedProviderTool.surface.projectId,
      sessionId: input.run.sessionId,
      runId: input.run.id,
      agentPackageId: input.run.packageRef.id,
      actorRef: input.run.actorUserId,
      runProviderSurfaceId: input.resolvedProviderTool.surface.id,
      runPermissionBoundaryId: input.input.runPermissionBoundary.boundaryId,
      ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
      payload: {
        toolCallId: input.toolCallId,
        toolName: input.toolDefinition.name,
        input: input.inputObject,
        schemaHash: stableHash(input.toolDefinition.inputSchema),
        boundaryHash: input.input.runPermissionBoundary.policyHash,
        productMode: input.resolvedProviderTool.resolvedTool.confirmationOwner === "product",
        directMode: input.resolvedProviderTool.resolvedTool.confirmationOwner !== "product"
      }
    });
    if (response === undefined || response.status !== "ok" || response.output === undefined) throw new ProductToolProviderCallError("provider_tool_invoke_failed");
    if (!isJsonRecord(response.output.result)) throw new ProductToolProviderCallError("provider_tool_output_not_json_object");
    return { output: response.output.result };
  }

  private async scheduleProviderConfirmationCallbacks(input: { readonly run: AgentRunRecord; readonly input: RuntimeToolCallInput; readonly toolCallId: string; readonly timestamp: string; readonly proposal: JsonObject }): Promise<void> {
    const payload = { runId: input.run.id, toolCallId: input.toolCallId, toolName: input.input.toolName, businessEffectProposal: input.proposal };
    await scheduleDurableCallbackEvent(this.repositories, { aggregateType: "run", aggregateId: `${input.run.id}_${input.toolCallId}_business_effect_proposed`, productId: input.run.productId, runId: input.run.id, eventType: "business_effect.proposed", payload, now: input.timestamp });
    await scheduleDurableCallbackEvent(this.repositories, { aggregateType: "run", aggregateId: `${input.run.id}_${input.toolCallId}_confirmation_required`, productId: input.run.productId, runId: input.run.id, eventType: "confirmation.required", payload, now: input.timestamp });
  }

  private async persistProviderInvocationRecord({ input, toolCallId, timestamp, toolDefinition, inputObject, output, status }: { readonly input: RuntimeToolCallInput; readonly toolCallId: string; readonly timestamp: string; readonly toolDefinition: ToolDefinition; readonly inputObject: JsonObject; readonly output: JsonObject; readonly status: "executed" | "failed" | "denied" }): Promise<void> {
    const surfaceId = input.runPermissionBoundary.providerRules?.runProviderSurfaceId;
    if (surfaceId === undefined) return;
    const surface = await this.repositories.runProviderSurfaces.get(surfaceId);
    const resolvedTool = surface?.tools.find((tool) => tool.toolName === input.toolName);
    if (resolvedTool === undefined) return;
    await this.repositories.providerInvocationRecords.upsert({
      id: `pinv_${toolCallId}`,
      runId: input.runId,
      toolCallId,
      providerId: resolvedTool.providerId,
      providerInstallationId: resolvedTool.providerInstallationId,
      toolName: input.toolName,
      requestId: `preq_${toolCallId}`,
      status,
      inputHash: stableHash(inputObject),
      outputHash: stableHash(output),
      auditRef: toolDefinition.auditPolicy,
      createdAt: timestamp
    });
  }

  private async persistRejectedToolCall({ input, toolCallId, timestamp, reason, details }: PersistRejectedToolCallInput): Promise<RuntimeToolCallResult> {
    const inputObject = isJsonRecord(input.input) ? input.input : {};
    const inputFingerprint = stableHash({ toolName: input.toolName, input: redactJsonObject(inputObject) });
    const failure = classifyToolFailure(reason, inputFingerprint);
    await this.persistToolCall({ input, toolCallId, timestamp, status: "denied", inputObject });
    await this.persistPermissionDecision({ input, toolCallId, timestamp, decision: "deny", reason, details });
    const trace = await this.appendTraceEvent(input.runId, "tool.call.denied", "permission_guard", timestamp, { toolCallId, toolName: input.toolName, reason, failure, inputFingerprint, details: redactJsonObject(detailsToJsonObject(details)) });
    const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.denied", details: { reason, ...detailsToJsonObject(details) } });
    return { status: "deny", reason, failure, auditRef: audit.id, traceRef: trace.id, llmSummary: `Tool ${input.toolName} was denied by Waggle Tool Proxy.`, redactedDetails: { toolName: input.toolName, reason } };
  }

  private async persistFailedToolCall({ input, toolCallId, timestamp, inputObject, reason, output }: { readonly input: RuntimeToolCallInput; readonly toolCallId: string; readonly timestamp: string; readonly inputObject: JsonObject; readonly reason: string; readonly output: JsonObject }): Promise<RuntimeToolCallResult> {
    const inputFingerprint = stableHash({ toolName: input.toolName, input: redactJsonObject(inputObject) });
    const failure = classifyToolFailure(reason, inputFingerprint);
    await this.persistToolCall({ input, toolCallId, timestamp, status: "failed", inputObject, output });
    const trace = await this.appendTraceEvent(input.runId, "tool.call.failed", "tool", timestamp, { toolCallId, toolName: input.toolName, reason, failure, inputFingerprint, output: redactJsonObject(output) });
    const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.failed", details: { reason, output: redactJsonObject(output) } });
    return {
      status: "error",
      reason,
      failure,
      output: redactJsonObject(output),
      auditRef: audit.id,
      traceRef: trace.id,
      llmSummary: `Tool ${input.toolName} failed during workspace execution.`,
      redactedDetails: { toolName: input.toolName, reason }
    };
  }

  private async findRepeatedToolFailure(runId: string, toolName: string, inputFingerprint: string): Promise<{ readonly code: string; readonly count: number } | undefined> {
    const failures = await this.repositories.traceEvents.query({ runIds: [runId], types: ["tool.call.failed", "tool.call.denied"] });
    const counts = new Map<string, number>();
    for (const event of failures) {
      if (readStringProperty(event.payload, "toolName") !== toolName || readStringProperty(event.payload, "inputFingerprint") !== inputFingerprint) continue;
      const failure = isJsonRecord(event.payload.failure) ? event.payload.failure : undefined;
      const code = readStringProperty(failure, "code");
      if (code === undefined || code === "tool_loop_guard_triggered") continue;
      const count = (counts.get(code) ?? 0) + 1;
      counts.set(code, count);
      if (count >= repeatedToolFailureThreshold) return { code, count };
    }
    return undefined;
  }

  private async checkIdempotency({ input, toolDefinition, toolCallId, timestamp, inputObject, idempotencyKey }: CheckIdempotencyInput): Promise<RuntimeToolCallResult | undefined> {
    if (!toolDefinitionRequiresIdempotency(toolDefinition)) {
      return undefined;
    }
    if (idempotencyKey === undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "tool_idempotency_key_required", details: { toolName: input.toolName } });
    }
    const recordId = toolCallIdempotencyRecordId(input.runId, idempotencyKey);
    const existing = await this.repositories.idempotencyKeys.get(recordId);
    if (existing === undefined) {
      return undefined;
    }
    const requestHash = stableHash(createToolIdempotencyComparableRequest(input, inputObject));
    if (existing.requestHash !== requestHash) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "tool_idempotency_conflict", details: { idempotencyKey } });
    }
    const existingToolCall = existing.resultRef === undefined ? undefined : await this.repositories.toolCalls.get(existing.resultRef);
    const replayOutput = existingToolCall?.output ?? {};
    await this.persistPermissionDecision({ input, toolCallId, timestamp, decision: "allow", reason: "tool_idempotency_replay", details: { idempotencyKey, resultRef: existing.resultRef ?? "" } });
    await this.persistToolCall({ input, toolCallId, timestamp, status: "executed", inputObject, output: replayOutput });
    const trace = await this.appendTraceEvent(input.runId, "tool.call.completed", "tool", timestamp, { toolCallId, toolName: input.toolName, idempotentReplayOf: existing.resultRef ?? "unknown" });
    const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.idempotent_replay", details: { idempotencyKey, resultRef: existing.resultRef ?? "" } });
    return {
      status: "ok",
      output: redactJsonObject(replayOutput),
      auditRef: audit.id,
      traceRef: trace.id,
      llmSummary: `Tool ${input.toolName} returned an idempotent replay result.`,
      redactedDetails: { toolName: input.toolName, idempotentReplay: true }
    };
  }

  private async persistIdempotencyCompletion({ input, toolCallId, timestamp, inputObject, idempotencyKey }: PersistIdempotencyCompletionInput): Promise<void> {
    if (idempotencyKey === undefined) {
      return;
    }
    const record: IdempotencyKeyRecord = {
      id: toolCallIdempotencyRecordId(input.runId, idempotencyKey),
      scope: "tool_call",
      key: idempotencyKey,
      requestHash: stableHash(createToolIdempotencyComparableRequest(input, inputObject)),
      status: "completed",
      resultRef: toolCallId,
      expiresAt: new Date(Date.parse(timestamp) + 24 * 60 * 60 * 1000).toISOString(),
      createdAt: timestamp,
      updatedAt: timestamp
    };
    await this.repositories.idempotencyKeys.upsert(record);
  }

  private async persistToolCall({ input, toolCallId, timestamp, status, inputObject, output }: PersistToolCallInput): Promise<ToolCallRecord> {
    const callingAgentId = input.callingAgentId ?? input.runPermissionBoundary.rootAgentId;
    const record: ToolCallRecord = {
      id: toolCallId,
      runId: input.runId,
      sessionId: input.sessionId,
      packageId: input.packageId,
      ...(callingAgentId === undefined ? {} : { callingAgentId }),
      ...(input.delegatedFromAgentId === undefined ? {} : { delegatedFromAgentId: input.delegatedFromAgentId }),
      toolName: input.toolName,
      status,
      input: redactJsonObject(inputObject),
      ...(output === undefined ? {} : { output: redactJsonObject(output) }),
      createdAt: timestamp
    };
    await this.repositories.toolCalls.upsert(record);
    return record;
  }

  private async persistPermissionDecision({ input, toolCallId, timestamp, decision, reason, details }: PersistPermissionDecisionInput): Promise<PermissionDecisionRecord> {
    const callingAgentId = input.callingAgentId ?? input.runPermissionBoundary.rootAgentId;
    const record: PermissionDecisionRecord = {
      id: `permission_decision_${toolCallId}`,
      runId: input.runId,
      toolCallId,
      ...(callingAgentId === undefined ? {} : { callingAgentId }),
      ...(input.delegatedFromAgentId === undefined ? {} : { delegatedFromAgentId: input.delegatedFromAgentId }),
      decision,
      reason,
      details: redactJsonObject(detailsToJsonObject(details)),
      createdAt: timestamp
    };
    await this.repositories.permissionDecisions.upsert(record);
    await this.appendTraceEvent(input.runId, "permission.decision.recorded", "permission_guard", timestamp, { toolCallId, toolName: input.toolName, ...(callingAgentId === undefined ? {} : { callingAgentId }), ...(input.delegatedFromAgentId === undefined ? {} : { delegatedFromAgentId: input.delegatedFromAgentId }), decision, reason });
    return record;
  }

  private async persistAudit({ input, toolCallId, timestamp, action, details }: PersistAuditInput): Promise<AuditRecord> {
    const record: AuditRecord = {
      id: `audit_${toolCallId}_${stableHash({ action, timestamp }).slice(7, 15)}`,
      runId: input.runId,
      actor: "tool_proxy",
      action,
      subject: { runId: input.runId, sessionId: input.sessionId, toolCallId, toolName: input.toolName },
      details: redactJsonObject(details),
      createdAt: timestamp
    };
    await this.repositories.auditRecords.create(record);
    return record;
  }

  private async appendTraceEvent(runId: string, type: string, actor: RunTraceEvent["actor"], timestamp: string, payload: JsonObject, id?: string): Promise<RunTraceEvent> {
    return this.repositories.traceEvents.append({
      ...(id === undefined ? {} : { id }),
      runId,
      type,
      timestamp,
      actor,
      payload,
      redactionLevel: "partial"
    });
  }
}

interface PersistRejectedToolCallInput {
  readonly input: RuntimeToolCallInput;
  readonly toolCallId: string;
  readonly timestamp: string;
  readonly reason: string;
  readonly details: Readonly<Record<string, unknown>>;
}

interface CheckIdempotencyInput {
  readonly input: RuntimeToolCallInput;
  readonly toolDefinition: ToolDefinition;
  readonly toolCallId: string;
  readonly timestamp: string;
  readonly inputObject: JsonObject;
  readonly idempotencyKey?: string;
}

interface PersistIdempotencyCompletionInput {
  readonly input: RuntimeToolCallInput;
  readonly toolCallId: string;
  readonly timestamp: string;
  readonly inputObject: JsonObject;
  readonly idempotencyKey?: string;
}

interface PersistToolCallInput {
  readonly input: RuntimeToolCallInput;
  readonly toolCallId: string;
  readonly timestamp: string;
  readonly status: ToolCallRecord["status"];
  readonly inputObject: JsonObject;
  readonly output?: JsonObject;
}

interface PersistPermissionDecisionInput {
  readonly input: RuntimeToolCallInput;
  readonly toolCallId: string;
  readonly timestamp: string;
  readonly decision: PermissionDecisionRecord["decision"];
  readonly reason: string;
  readonly details: Readonly<Record<string, unknown>>;
}

interface PersistAuditInput {
  readonly input: RuntimeToolCallInput;
  readonly toolCallId: string;
  readonly timestamp: string;
  readonly action: string;
  readonly details: JsonObject;
}

const repeatedToolFailureThreshold = 3;

function classifyToolFailure(reason: string, inputFingerprint: string): ToolFailure {
  const code = safeToolFailureCode(reason);
  if (code === "tool_loop_guard_triggered") return toolFailure("internal", code, "stop", false, inputFingerprint);
  if (code.includes("patch") && (code.includes("parse") || code.includes("invalid") || code.includes("malformed"))) return toolFailure("patch_parse", code, "revise_input", false, inputFingerprint);
  if (code.includes("schema") || code === "invalid_tool_input") return toolFailure("schema_input", code, "revise_input", false, inputFingerprint);
  if (code.includes("path") || code.includes("symlink") || code.includes("outside_workspace")) return toolFailure("path_guard", code, "revise_input", false, inputFingerprint);
  if (code.includes("workspace") || code.includes("run_workspace_view")) return toolFailure("workspace_view", code, "inspect_workspace", false, inputFingerprint);
  if (code.includes("provider") || code.includes("upstream") || code.includes("timeout") || code.includes("unavailable") || code.includes("rate_limit")) {
    const retryable = code.includes("timeout") || code.includes("unavailable") || code.includes("rate_limit") || code.includes("transient");
    return toolFailure("provider", code, retryable ? "retry" : "contact_operator", retryable, inputFingerprint);
  }
  if (code.includes("deny") || code.includes("forbidden") || code.includes("permission") || code.includes("policy") || code.includes("scope") || code.includes("boundary") || code.includes("integration") || code.includes("unknown_tool") || code.includes("idempotency")) {
    return toolFailure("policy", code, "request_permission", false, inputFingerprint);
  }
  return toolFailure("internal", code, "contact_operator", false, inputFingerprint);
}

function toolFailure(category: ToolFailure["category"], code: string, recoveryAction: ToolFailure["recoveryAction"], retryable: boolean, inputFingerprint: string): ToolFailure {
  return { category, code, reason: publicToolFailureReason(category), recoveryAction, retryable, inputFingerprint };
}

function safeToolFailureCode(reason: string): string {
  const normalized = reason.trim().toLowerCase().replace(/[^a-z0-9_.-]+/gu, "_").replace(/^_+|_+$/gu, "").slice(0, 64);
  return normalized.length === 0 ? "tool_execution_failed" : normalized;
}

function publicToolFailureReason(category: ToolFailure["category"]): string {
  if (category === "schema_input" || category === "patch_parse") return "The tool input must be revised.";
  if (category === "path_guard" || category === "workspace_view") return "The requested workspace operation is not available.";
  if (category === "policy") return "The tool call is not allowed by the active policy.";
  if (category === "provider") return "The tool provider could not complete the request.";
  return "The tool call could not be completed safely.";
}

function requiresWorkspaceConfirmation(output: JsonObject): boolean {
  return output.requiresConfirmation === true;
}

function isWorkspaceDenied(output: JsonObject): boolean {
  return output.denied === true;
}

function workspaceToolFailure(output: JsonObject): string | undefined {
  return readStringProperty(output, "error");
}

function readStringProperty(value: JsonObject | undefined, key: string): string | undefined {
  const found = value?.[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

async function waitForConfirmationPoll(signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const complete = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timeout = globalThis.setTimeout(complete, 100);
    const abort = () => {
      globalThis.clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      reject(signal?.reason ?? new Error("tool_confirmation_wait_aborted"));
    };
    if (signal === undefined) return;
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

