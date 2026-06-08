import { createHmac, randomUUID } from "node:crypto";
import type { AgentRunRecord, JsonObject, ProductIntegrationManifest, ProviderInstallation, ResolvedToolCapability, RuntimeToolCallInput, RuntimeToolCallResult, RuntimeToolExecutor, RunProviderSurface, RunTraceEvent, ToolDefinition } from "@crewbeelab/waggle-protocol";
import { scheduleDurableCallbackEvent } from "../events/durable-callbacks.js";
import { evaluateToolCall } from "../permissions/permission-guard.js";
import { isJsonRecord } from "../json/json-contract.js";
import { ProviderHttpClient, providerCredentialResolverFromEnv } from "../product-integration/provider-http-client.js";
import { isToolAllowedByProductIntegration } from "../product-integration/product-integration-validation.js";
import type { AuditRecord, IdempotencyKeyRecord, PermissionDecisionRecord, ToolCallRecord, WaggleRepositories } from "../storage/repositories.js";
import { WorkspaceToolService } from "../workspaces/workspace-tools.js";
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

export interface RuntimeToolExecutorRepositories extends Pick<WaggleRepositories, "agentRuns" | "productIntegrations" | "providerInstallations" | "toolDefinitions" | "runProviderSurfaces" | "providerInvocationRecords" | "toolCalls" | "permissionDecisions" | "traceEvents" | "auditRecords" | "idempotencyKeys" | "workspaces" | "runWorkspaceViews" | "workspaceFileOperations" | "outboxEvents" | "callbackDeliveries"> {}

export interface ProductToolProviderClient {
  call(input: ProductToolProviderCallInput): Promise<ProductToolProviderCallResult>;
}

export interface ProductToolProviderCallInput {
  readonly productId: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly toolCallId: string;
  readonly toolDefinition: ToolDefinition;
  readonly input: JsonObject;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export interface ProductToolProviderCallResult {
  readonly output: JsonObject;
}

interface ResolvedRunProviderTool {
  readonly surface: RunProviderSurface;
  readonly resolvedTool: ResolvedToolCapability;
  readonly installation: ProviderInstallation;
}

export type ProductToolProviderFetch = (url: string, init: ProductToolProviderFetchInit) => Promise<ProductToolProviderFetchResponse>;

export interface ProductToolProviderFetchInit {
  readonly method: "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly signal?: AbortSignal;
}

export interface ProductToolProviderFetchResponse {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface HttpProductToolProviderClientOptions {
  readonly productIntegration: ProductIntegrationManifest;
  readonly fetch?: ProductToolProviderFetch;
  readonly serviceToken?: string | ((input: ProductToolProviderCallInput) => string | undefined | Promise<string | undefined>);
  readonly hmacSecret?: string | ((input: ProductToolProviderCallInput) => string | undefined | Promise<string | undefined>);
  readonly retryDelay?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
}

export class ProductToolProviderCallError extends Error {
  constructor(
    readonly reason: string,
    readonly statusCode?: number
  ) {
    super(statusCode === undefined ? reason : `${reason}: ${statusCode}`);
    this.name = "ProductToolProviderCallError";
  }
}

export class HttpProductToolProviderClient implements ProductToolProviderClient {
  private readonly fetchImplementation: ProductToolProviderFetch;

  constructor(private readonly options: HttpProductToolProviderClientOptions) {
    this.fetchImplementation = options.fetch ?? globalFetch;
  }

  async call(input: ProductToolProviderCallInput): Promise<ProductToolProviderCallResult> {
    const baseUrl = this.options.productIntegration.toolProvider.baseUrl;
    if (baseUrl === undefined) {
      throw new ProductToolProviderCallError("product_tool_provider_base_url_missing");
    }
    const protocol = this.options.productIntegration.toolProvider.protocol ?? "http";
    if (protocol !== "http") {
      throw new ProductToolProviderCallError("product_tool_provider_protocol_unsupported");
    }

    const requestUrl = resolveProductToolProviderUrl(baseUrl, input.toolDefinition);
    const requestBody = JSON.stringify(createProductToolProviderRequest(input));
    const headers = await this.createHeaders(input, requestBody);
    const timeoutMs = input.toolDefinition.timeoutMs || this.options.productIntegration.toolProvider.timeoutMs;
    const maxAttempts = shouldRetryToolProviderCall(input) ? Math.max(1, input.toolDefinition.retryPolicy?.maxAttempts ?? this.options.productIntegration.toolProvider.retryPolicy.maxAttempts) : 1;
    let lastError: ProductToolProviderCallError | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const abortScope = createProviderAbortScope(input.signal, timeoutMs);
      try {
        const response = await this.fetchImplementation(requestUrl, {
          method: "POST",
          headers,
          body: requestBody,
          signal: abortScope.signal
        });
        abortScope.dispose();
        if (!response.ok) {
          const error = new ProductToolProviderCallError("product_tool_provider_http_error", response.status);
          if (attempt < maxAttempts && isRetryableStatus(response.status)) {
            lastError = error;
            await this.delayBeforeRetry(attempt, input.signal);
            continue;
          }
          throw error;
        }
        return parseProductToolProviderResponse(await readProductToolProviderJson(response));
      } catch (error) {
        const normalized = normalizeProductToolProviderError(error, abortScope.reason());
        abortScope.dispose();
        if (attempt < maxAttempts && normalized.reason !== "product_tool_provider_timeout" && normalized.reason !== "product_tool_provider_aborted") {
          lastError = normalized;
          await this.delayBeforeRetry(attempt, input.signal);
          continue;
        }
        throw normalized;
      }
    }

    throw lastError ?? new ProductToolProviderCallError("product_tool_provider_error");
  }

  private async createHeaders(input: ProductToolProviderCallInput, requestBody: string): Promise<Readonly<Record<string, string>>> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-waggle-product-id": input.productId,
      "x-waggle-run-id": input.runId,
      "x-waggle-session-id": input.sessionId,
      "x-waggle-tool-call-id": input.toolCallId,
      "x-waggle-tool-name": input.toolDefinition.name,
      "x-waggle-request-body-sha256": stableHash(requestBody)
    };
    if (input.idempotencyKey !== undefined) {
      headers["idempotency-key"] = input.idempotencyKey;
    }
    const auth = this.options.productIntegration.toolProvider.auth;
    if (auth === "service_token") {
      const token = await resolveServiceToken(this.options.serviceToken, input);
      if (token === undefined || token.length === 0) {
        throw new ProductToolProviderCallError("product_tool_provider_service_token_missing");
      }
      headers.authorization = `Bearer ${token}`;
    } else if (auth !== "none") {
      if (auth !== "hmac") {
        throw new ProductToolProviderCallError("product_tool_provider_auth_unsupported");
      }
      const secret = await resolveHmacSecret(this.options.hmacSecret, input);
      if (secret === undefined || secret.length === 0) {
        throw new ProductToolProviderCallError("product_tool_provider_hmac_secret_missing");
      }
      headers["x-waggle-signature"] = signProductToolProviderRequest(secret, requestBody);
    }
    return headers;
  }

  private async delayBeforeRetry(attempt: number, signal: AbortSignal | undefined): Promise<void> {
    const backoffMs = Math.max(0, this.options.productIntegration.toolProvider.retryPolicy.backoffMs ?? 0) * attempt;
    if (backoffMs === 0) {
      return;
    }
    if (isAbortSignalAborted(signal)) {
      throw new ProductToolProviderCallError("product_tool_provider_aborted");
    }
    const delay = this.options.retryDelay ?? defaultRetryDelay;
    await delay(backoffMs, signal);
    if (isAbortSignalAborted(signal)) {
      throw new ProductToolProviderCallError("product_tool_provider_aborted");
    }
  }
}

function isAbortSignalAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function createProductToolProviderRequest(input: ProductToolProviderCallInput): JsonObject {
  return {
    kind: "waggle.product_tool_call",
    productId: input.productId,
    runId: input.runId,
    sessionId: input.sessionId,
    workspaceId: input.workspaceId,
    actorUserId: input.actorUserId,
    toolCallId: input.toolCallId,
    toolName: input.toolDefinition.name,
    input: input.input,
    ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey })
  };
}

async function resolveServiceToken(
  serviceToken: HttpProductToolProviderClientOptions["serviceToken"],
  input: ProductToolProviderCallInput
): Promise<string | undefined> {
  if (typeof serviceToken === "function") {
    return serviceToken(input);
  }
  return serviceToken;
}

async function resolveHmacSecret(
  hmacSecret: HttpProductToolProviderClientOptions["hmacSecret"],
  input: ProductToolProviderCallInput
): Promise<string | undefined> {
  if (typeof hmacSecret === "function") {
    return hmacSecret(input);
  }
  return hmacSecret;
}

function signProductToolProviderRequest(secret: string, requestBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(requestBody).digest("hex")}`;
}

function resolveProductToolProviderUrl(baseUrl: string, toolDefinition: ToolDefinition): string {
  const endpoint = toolDefinition.endpoint;
  if (endpoint === undefined || endpoint.length === 0) {
    return baseUrl;
  }
  if (endpoint.startsWith("//") || /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(endpoint)) {
    throw new ProductToolProviderCallError("product_tool_provider_absolute_endpoint_forbidden");
  }
  if (endpoint.startsWith("/")) {
    const base = new URL(baseUrl);
    return `${base.origin}${endpoint}`;
  }
  return new URL(endpoint, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

function shouldRetryToolProviderCall(input: ProductToolProviderCallInput): boolean {
  return input.toolDefinition.effect === "read" || input.idempotencyKey !== undefined;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

async function readProductToolProviderJson(response: ProductToolProviderFetchResponse): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ProductToolProviderCallError("product_tool_provider_invalid_json", response.status);
  }
}

function parseProductToolProviderResponse(payload: unknown): ProductToolProviderCallResult {
  if (!isJsonRecord(payload)) {
    throw new ProductToolProviderCallError("product_tool_provider_invalid_response");
  }
  if (payload.status === "ok") {
    if (!isJsonRecord(payload.output)) {
      throw new ProductToolProviderCallError("product_tool_provider_invalid_output");
    }
    return { output: payload.output };
  }
  if ("status" in payload && payload.status !== "ok") {
    throw new ProductToolProviderCallError("product_tool_provider_non_ok_result");
  }
  if (isJsonRecord(payload.output)) {
    return { output: payload.output };
  }
  return { output: payload };
}

function normalizeProductToolProviderError(error: unknown, abortReason?: ProductToolProviderCallError): ProductToolProviderCallError {
  if (error instanceof ProductToolProviderCallError) {
    return error;
  }
  if (abortReason !== undefined) {
    return abortReason;
  }
  if (error instanceof Error && error.name === "AbortError") {
    return new ProductToolProviderCallError("product_tool_provider_timeout");
  }
  if (error instanceof Error && error.message === "product_tool_provider_timeout") {
    return new ProductToolProviderCallError("product_tool_provider_timeout");
  }
  return new ProductToolProviderCallError("product_tool_provider_error");
}

function createProviderAbortScope(parentSignal: AbortSignal | undefined, timeoutMs: number): ProviderAbortScope {
  const controller = new AbortController();
  let reason: ProductToolProviderCallError | undefined;
  const timeout = setTimeout(() => {
    reason = new ProductToolProviderCallError("product_tool_provider_timeout");
    controller.abort(reason);
  }, timeoutMs);
  const abortFromParent = (): void => {
    reason = new ProductToolProviderCallError("product_tool_provider_aborted");
    controller.abort(reason);
  };
  if (parentSignal?.aborted === true) {
    abortFromParent();
  } else {
    parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  }
  return {
    signal: controller.signal,
    reason: () => reason,
    dispose: () => {
      clearTimeout(timeout);
      parentSignal?.removeEventListener("abort", abortFromParent);
    }
  };
}

interface ProviderAbortScope {
  readonly signal: AbortSignal;
  reason(): ProductToolProviderCallError | undefined;
  dispose(): void;
}

function defaultRetryDelay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted === true) {
    return Promise.reject(new ProductToolProviderCallError("product_tool_provider_aborted"));
  }
  return new Promise((resolve, reject) => {
    const cleanup = (): void => signal?.removeEventListener("abort", abort);
    const timeout = setTimeout(() => {
      cleanup();
      resolve();
    }, milliseconds);
    const abort = (): void => {
      clearTimeout(timeout);
      cleanup();
      reject(new ProductToolProviderCallError("product_tool_provider_aborted"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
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

const globalFetch: ProductToolProviderFetch = async (url, init) => {
  const response = await fetch(url, init);
  return {
    ok: response.ok,
    status: response.status,
    json: () => response.json(),
    text: () => response.text()
  };
};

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

    const scopeMismatches = findRuntimeToolCallScopeMismatches(input, run);
    if (scopeMismatches.length > 0) {
      return this.persistRejectedToolCall({ input, toolCallId, timestamp, reason: "runtime_tool_call_scope_mismatch", details: { mismatches: scopeMismatches } });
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
    if (resolvedProviderTool === undefined) {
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

    const startedTrace = await this.appendTraceEvent(input.runId, "tool.call.started", "tool", timestamp, { toolCallId, toolName: input.toolName, input: redactJsonObject(inputObject) });
    let providerResult: ProductToolProviderCallResult;
    try {
      const workspaceResult = await new WorkspaceToolService({ repositories: this.repositories, now: this.now }).execute({ run, toolCallId, toolName: input.toolName, input: inputObject });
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
      const trace = await this.appendTraceEvent(input.runId, "tool.call.failed", "tool", timestamp, { toolCallId, toolName: input.toolName, reason: normalized.reason, ...(normalized.statusCode === undefined ? {} : { statusCode: normalized.statusCode }) });
      const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.failed", details: { reason: normalized.reason, ...(normalized.statusCode === undefined ? {} : { statusCode: normalized.statusCode }) } });
      return { status: "error", reason: normalized.reason, auditRef: audit.id, traceRef: trace.id, llmSummary: "Product Tool Provider call failed before returning validated output.", redactedDetails: { toolName: input.toolName, reason: normalized.reason } };
    }
    const outputSchemaErrors = validateJsonSchema(providerResult.output, toolDefinition.outputSchema, "output");
    if (outputSchemaErrors.length > 0) {
      await this.persistToolCall({ input, toolCallId, timestamp, status: "failed", inputObject, output: providerResult.output });
      const trace = await this.appendTraceEvent(input.runId, "tool.call.failed", "tool", timestamp, { toolCallId, toolName: input.toolName, schemaErrors: outputSchemaErrors });
      const audit = await this.persistAudit({ input, toolCallId, timestamp, action: "tool_call.failed", details: { reason: "tool_output_schema_invalid", schemaErrors: outputSchemaErrors } });
      return { status: "error", reason: "tool_output_schema_invalid", auditRef: audit.id, traceRef: trace.id, llmSummary: "Tool output failed schema validation.", redactedDetails: { toolName: input.toolName, schemaErrors: outputSchemaErrors } };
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

