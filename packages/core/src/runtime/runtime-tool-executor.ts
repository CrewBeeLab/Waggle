import { createHash, randomUUID } from "node:crypto";
import type { JsonObject, JsonSchema, RuntimeToolCallInput, RuntimeToolCallResult, RuntimeToolExecutor, RunTraceEvent, ToolDefinition } from "@crewbeelab/waggle-protocol";
import { evaluateToolCall } from "../permissions/permission-guard.js";
import { isJsonRecord } from "../json/json-contract.js";
import type { AuditRecord, IdempotencyKeyRecord, PermissionDecisionRecord, ToolCallRecord, WaggleRepositories } from "../storage/repositories.js";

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

export interface RuntimeToolExecutorRepositories extends Pick<WaggleRepositories, "agentRuns" | "toolDefinitions" | "toolCalls" | "permissionDecisions" | "traceEvents" | "auditRecords" | "idempotencyKeys"> {}

export interface ProductToolProviderClient {
  call(input: ProductToolProviderCallInput): Promise<ProductToolProviderCallResult>;
}

export interface ProductToolProviderCallInput {
  readonly runId: string;
  readonly sessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly toolCallId: string;
  readonly toolDefinition: ToolDefinition;
  readonly input: JsonObject;
  readonly idempotencyKey?: string;
}

export interface ProductToolProviderCallResult {
  readonly output: JsonObject;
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
    const timestamp = this.now();
    const toolCallId = input.toolCallId ?? input.runtimeToolCallId ?? `tool_call_${randomUUID()}`;
    const run = await this.repositories.agentRuns.get(input.runId);
    if (run === undefined) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "run_not_found", details: { runId: input.runId } });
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

    const startedTrace = await this.appendTraceEvent(input.runId, "tool.call.started", "tool", timestamp, { toolCallId, toolName: input.toolName, input: redactJsonObject(inputObject) });
    const providerResult = await this.productToolProvider.call({
      runId: input.runId,
      sessionId: input.sessionId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      toolCallId,
      toolDefinition,
      input: inputObject,
      ...(idempotencyKey === undefined ? {} : { idempotencyKey })
    });
    const outputSchemaErrors = validateJsonSchema(providerResult.output, toolDefinition.outputSchema, "output");
    if (outputSchemaErrors.length > 0) {
      await this.persistToolCall({ input, toolCallId, timestamp, status: "failed", inputObject, output: providerResult.output });
      const trace = await this.appendTraceEvent(input.runId, "tool.call.failed", "tool", timestamp, { toolCallId, toolName: input.toolName, schemaErrors: outputSchemaErrors });
      const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.failed", details: { reason: "tool_output_schema_invalid", schemaErrors: outputSchemaErrors } });
      return { status: "error", reason: "tool_output_schema_invalid", auditRef: audit.id, traceRef: trace.id, llmSummary: "Tool output failed schema validation.", redactedDetails: { toolName: input.toolName, schemaErrors: outputSchemaErrors } };
    }

    await this.persistToolCall({ input, toolCallId, timestamp, status: "executed", inputObject, output: providerResult.output });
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

  private async persistRejectedToolCall({ input, toolCallId, timestamp, reason, details }: PersistRejectedToolCallInput): Promise<RuntimeToolCallResult> {
    const inputObject = isJsonRecord(input.input) ? input.input : {};
    await this.persistToolCall({ input, toolCallId, timestamp, status: "denied", inputObject });
    await this.persistPermissionDecision({ input, toolCallId, timestamp, decision: "deny", reason, details });
    const trace = await this.appendTraceEvent(input.runId, "tool.call.denied", "permission_guard", timestamp, { toolCallId, toolName: input.toolName, reason, details: redactJsonObject(detailsToJsonObject(details)) });
    const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.denied", details: { reason, ...detailsToJsonObject(details) } });
    return { status: "deny", reason, auditRef: audit.id, traceRef: trace.id, llmSummary: `Tool ${input.toolName} was denied by Waggle Tool Proxy.`, redactedDetails: { toolName: input.toolName, reason } };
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
    const record: ToolCallRecord = {
      id: toolCallId,
      runId: input.runId,
      sessionId: input.sessionId,
      packageId: input.packageId,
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
    const record: PermissionDecisionRecord = {
      id: `permission_decision_${toolCallId}`,
      runId: input.runId,
      toolCallId,
      decision,
      reason,
      details: redactJsonObject(detailsToJsonObject(details)),
      createdAt: timestamp
    };
    await this.repositories.permissionDecisions.upsert(record);
    await this.appendTraceEvent(input.runId, "permission.decision.recorded", "permission_guard", timestamp, { toolCallId, toolName: input.toolName, decision, reason });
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

  private async appendTraceEvent(runId: string, type: string, actor: RunTraceEvent["actor"], timestamp: string, payload: JsonObject): Promise<RunTraceEvent> {
    const sequence = await this.nextTraceSequence(runId);
    const event: RunTraceEvent = {
      id: `trace_${runId}_${sequence.toString().padStart(4, "0")}`,
      runId,
      type,
      sequence,
      timestamp,
      actor,
      payload,
      redactionLevel: "partial"
    };
    await this.repositories.traceEvents.create(event);
    return event;
  }

  private async nextTraceSequence(runId: string): Promise<number> {
    const events = await this.repositories.traceEvents.list();
    return events.filter((event) => event.runId === runId).reduce((max, event) => Math.max(max, event.sequence), 0) + 1;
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

function validateJsonSchema(value: unknown, schema: JsonSchema, path: string): readonly string[] {
  const errors: string[] = [];
  const type = schema.type;
  if (typeof type === "string" && !jsonValueMatchesType(value, type)) {
    errors.push(`${path} must be ${type}`);
    return errors;
  }
  if (type === "object" && isJsonRecord(value)) {
    const required = Array.isArray(schema.required) ? schema.required.filter((entry): entry is string => typeof entry === "string") : [];
    for (const requiredKey of required) {
      if (!(requiredKey in value)) {
        errors.push(`${path}.${requiredKey} is required`);
      }
    }
    const properties = isJsonRecord(schema.properties) ? schema.properties : {};
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (key in value && isJsonRecord(propertySchema)) {
        errors.push(...validateJsonSchema(value[key], propertySchema, `${path}.${key}`));
      }
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${path} must be one of ${schema.enum.map(String).join(", ")}`);
  }
  if (typeof value === "number" && typeof schema.minimum === "number" && value < schema.minimum) {
    errors.push(`${path} must be >= ${schema.minimum}`);
  }
  if (typeof value === "number" && typeof schema.maximum === "number" && value > schema.maximum) {
    errors.push(`${path} must be <= ${schema.maximum}`);
  }
  return errors;
}

function jsonValueMatchesType(value: unknown, type: string): boolean {
  if (type === "object") {
    return isJsonRecord(value);
  }
  if (type === "array") {
    return Array.isArray(value);
  }
  if (type === "integer") {
    return Number.isInteger(value);
  }
  if (type === "number") {
    return typeof value === "number";
  }
  if (type === "string") {
    return typeof value === "string";
  }
  if (type === "boolean") {
    return typeof value === "boolean";
  }
  if (type === "null") {
    return value === null;
  }
  return true;
}

function toolDefinitionRequiresIdempotency(toolDefinition: ToolDefinition): boolean {
  return toolDefinition.idempotencyRequired === true || toolDefinition.idempotency?.required === true || toolDefinition.effect === "write" || toolDefinition.effect === "destructive" || toolDefinition.effect === "system" || toolDefinition.directBusinessWrite === true;
}

function readIdempotencyKey(input: JsonObject): string | undefined {
  const direct = input.idempotencyKey;
  return typeof direct === "string" && direct.length > 0 ? direct : undefined;
}

function toolCallIdempotencyRecordId(runId: string, key: string): string {
  return `tool_call:${runId}:${key}`;
}

function createToolIdempotencyComparableRequest(input: RuntimeToolCallInput, inputObject: JsonObject): JsonObject {
  return { runId: input.runId, sessionId: input.sessionId, packageId: input.packageId, workspaceId: input.workspaceId, actorUserId: input.actorUserId, toolName: input.toolName, input: inputObject };
}

function createBusinessEffectProposalPayload({ input, toolCallId, timestamp, inputObject, reason }: { readonly input: RuntimeToolCallInput; readonly toolCallId: string; readonly timestamp: string; readonly inputObject: JsonObject; readonly reason: string }): JsonObject {
  return {
    id: `proposal_${stableHash({ runId: input.runId, toolCallId }).slice(7, 19)}`,
    runId: input.runId,
    productId: input.runPermissionBoundary.productId,
    workspaceId: input.workspaceId,
    kind: "business_effect_proposal",
    summary: typeof inputObject.summary === "string" ? inputObject.summary : `Confirm ${input.toolName}`,
    actions: [{ actionType: input.toolName, summary: reason, payload: redactJsonObject(inputObject) }],
    requiresConfirmation: true,
    editable: true,
    riskLevel: "medium",
    sourceRefs: [{ type: "tool_call", id: toolCallId }],
    createdAt: timestamp
  };
}

function detailsToJsonObject(details: Readonly<Record<string, unknown>>): JsonObject {
  return Object.fromEntries(Object.entries(details));
}

function redactJsonObject(value: JsonObject): JsonObject {
  return redactJsonValue(value) as JsonObject;
}

function redactJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactJsonValue);
  }
  if (isJsonRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, isSensitiveKey(key) ? "[redacted]" : redactJsonValue(entry)]));
  }
  if (typeof value === "string") {
    return value.replace(/(token|secret|password|key)=([^\s]+)/gi, "$1=[redacted]");
  }
  return value;
}

function isSensitiveKey(key: string): boolean {
  return /token|secret|password|apiKey|credential|authorization/i.test(key);
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}
