import { evaluateToolCall } from "@crewbeelab/waggle-core";
import type { ExplainRuleRef, JsonObject, PermissionExplainResult, RunPermissionBoundary } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance } from "fastify";
import { parseExplainToolPermissionBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterExplainHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

export function registerExplainHttpRoutes({ app, services }: RegisterExplainHttpRoutesInput): void {
  for (const prefix of ["/waggle/v1/explain", "/waggle/v1/dev/explain"] as const) {
    app.post(`${prefix}/permission`, async (request, reply) => explainPermission({ body: request.body, reply, services }));
    app.post(`${prefix}/tool-call`, async (request, reply) => explainToolCall({ body: request.body, reply, services }));
    app.post(`${prefix}/run-permission-boundary`, async (request, reply) => explainRunPermissionBoundary({ body: request.body, reply, services }));
    app.post(`${prefix}/sandbox`, async () => ({
      kind: "SandboxExplainResult",
      defaultProfile: "product_api",
      failClosed: true,
      summary: "product_api runs do not receive shell, filesystem, or arbitrary network access by default."
    }));
    app.post(`${prefix}/scheduler`, async () => ({
      kind: "SchedulerExplainResult",
      defaultWorkerProfile: "product_api",
      sessionAffinity: true,
      summary: "Scheduler prefers long-running product_api workers and preserves AgentSession affinity before sandbox escalation."
    }));
    app.post(`${prefix}/session-world`, async (request, reply) => explainSessionWorld({ body: request.body, reply, services }));
  }
}

interface ExplainHandlerInput {
  readonly body: unknown;
  readonly reply: { code(statusCode: number): { send(payload: JsonObject): unknown } };
  readonly services: ControlPlaneServices;
}

async function explainPermission({ body, reply, services }: ExplainHandlerInput): Promise<PermissionExplainResult | unknown> {
  const parsed = parseExplainToolPermissionBody(body);
  if (parsed === undefined) {
    return reply.code(400).send({ error: "invalid_tool_permission_explain_request" });
  }

  const run = await services.runs.get(parsed.runId);
  if (run === undefined) {
    return reply.code(404).send({ error: "run_not_found", runId: parsed.runId });
  }
  const runPermissionBoundary = await services.runPermissionBoundaries.getForRun(parsed.runId);
  if (runPermissionBoundary === undefined) {
    return reply.code(404).send({ error: "run_permission_boundary_not_found", runId: parsed.runId });
  }
  const toolDefinition = await services.tools.get(parsed.toolName);
  const decision = evaluateToolCall({
    runPermissionBoundary,
    ...(toolDefinition === undefined ? {} : { toolDefinition }),
    request: {
      toolName: parsed.toolName,
      packageId: parsed.packageId ?? run.packageRef.id,
      sessionId: parsed.sessionId ?? run.sessionId,
      workspaceId: parsed.workspaceId ?? run.workspaceId
    },
    now: parsed.now ?? new Date()
  });

  return createPermissionExplainResult({ runPermissionBoundary, toolName: parsed.toolName, decision });
}

async function explainToolCall(input: ExplainHandlerInput): Promise<JsonObject | unknown> {
  const result = await explainPermission(input);
  if (!isJsonObject(result) || !("decision" in result)) return result;
  return {
    kind: "ToolCallExplainResult",
    permission: result,
    toolProxyOnly: true,
    checks: ["input_schema", "run_permission_boundary", "permission_guard", "confirmation_gate", "idempotency", "redaction", "trace", "audit"]
  };
}

async function explainRunPermissionBoundary({ body, reply, services }: ExplainHandlerInput): Promise<JsonObject | unknown> {
  const runId = readStringField(body, "runId");
  if (runId === undefined) {
    return reply.code(400).send({ error: "invalid_request", required: ["runId"] });
  }
  const boundary = await services.runPermissionBoundaries.getForRun(runId);
  if (boundary === undefined) {
    return reply.code(404).send({ error: "run_permission_boundary_not_found", runId });
  }
  return {
    kind: "RunPermissionBoundaryExplainResult",
    runId,
    boundaryId: boundary.boundaryId,
    allowedTools: boundary.allowedTools,
    askTools: boundary.askTools,
    deniedTools: boundary.deniedTools,
    policyHash: boundary.policyHash,
    expiresAt: boundary.expiresAt,
    explainSummary: "RunPermissionBoundary is compiled by the Control Plane and enforced by Tool Proxy on every tool call.",
    decisionMatrix: {
      allow: boundary.allowedTools,
      ask: boundary.askTools,
      deny: boundary.deniedTools
    }
  };
}

async function explainSessionWorld({ body, reply, services }: ExplainHandlerInput): Promise<JsonObject | unknown> {
  const sessionId = readStringField(body, "sessionId");
  if (sessionId === undefined) {
    return reply.code(400).send({ error: "invalid_request", required: ["sessionId"] });
  }
  const world = await services.sessions.sessionWorld(sessionId);
  if (world === undefined) {
    return reply.code(404).send({ error: "session_not_found", sessionId });
  }
  return {
    kind: "SessionWorldExplainResult",
    sessionId,
    environment: world.environment,
    availableToolCount: world.availableTools?.length ?? 0,
    activeRunPermissionBoundaryIds: world.permissionState.activeRunPermissionBoundaryIds,
    summary: "SessionWorld resolves product context references, environment, available tools, and active run permission boundaries without exposing product credentials."
  };
}

interface CreatePermissionExplainResultInput {
  readonly runPermissionBoundary: RunPermissionBoundary;
  readonly toolName: string;
  readonly decision: ReturnType<typeof evaluateToolCall>;
}

function createPermissionExplainResult({ runPermissionBoundary, toolName, decision }: CreatePermissionExplainResultInput): PermissionExplainResult {
  return {
    runId: runPermissionBoundary.runId,
    toolName,
    decision: decision.decision,
    reason: decision.reason,
    matchedRules: explainRulesForDecision(runPermissionBoundary, toolName, decision.reason),
    sanitizedDetails: { ...decision.details }
  };
}

function explainRulesForDecision(runPermissionBoundary: RunPermissionBoundary, toolName: string, reason: string): readonly ExplainRuleRef[] {
  const rules: ExplainRuleRef[] = [
    { source: "agent_package", id: runPermissionBoundary.packageId, summary: `AgentPackage declares run tool access for ${toolName}` },
    { source: "tool_definition", id: toolName, summary: `ToolDefinition metadata participates in permission evaluation: ${reason}` },
    { source: "deployment_policy", id: runPermissionBoundary.boundaryId, summary: "RunPermissionBoundary is the authoritative per-run execution boundary" }
  ];
  if (runPermissionBoundary.askTools.length > 0) {
    rules.push({ source: "confirmation_policy", id: runPermissionBoundary.boundaryId, summary: "askTools and confirmation rules require product-owned confirmation when matched" });
  }
  return rules;
}

function readStringField(value: unknown, key: string): string | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
