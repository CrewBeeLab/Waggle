import { evaluateToolCall } from "@crewbeelab/waggle-core";
import type { ExplainRuleRef, PermissionExplainResult, RunPermissionBoundary } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance } from "fastify";
import { parseExplainToolPermissionBody, parseToolDefinitionValidationBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterToolHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface ToolParams {
  readonly toolName: string;
}

export function registerToolHttpRoutes({ app, services }: RegisterToolHttpRoutesInput): void {
  app.get("/waggle/v1/tools", async () => ({
    tools: await services.tools.list()
  }));

  app.post("/waggle/v1/tools/validate", async (request, reply) => {
    const body = parseToolDefinitionValidationBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_tool_validation_request" });
    }
    return Array.isArray(body) ? services.tools.validateDefinitions(body) : services.tools.validateDefinition(body);
  });

  app.post("/waggle/v1/tools/explain-permission", async (request, reply) => {
    const body = parseExplainToolPermissionBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_tool_permission_explain_request" });
    }

    const run = await services.runs.get(body.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: body.runId });
    }
    const runPermissionBoundary = await services.runPermissionBoundaries.getForRun(body.runId);
    if (runPermissionBoundary === undefined) {
      return reply.code(404).send({ error: "run_permission_boundary_not_found", runId: body.runId });
    }
    const toolDefinition = await services.tools.get(body.toolName);
    const decision = evaluateToolCall({
      runPermissionBoundary,
      ...(toolDefinition === undefined ? {} : { toolDefinition }),
      request: {
        toolName: body.toolName,
        packageId: body.packageId ?? run.packageRef.id,
        sessionId: body.sessionId ?? run.sessionId,
        workspaceId: body.workspaceId ?? run.workspaceId
      },
      now: body.now ?? new Date()
    });

    return createPermissionExplainResult({ runPermissionBoundary, toolName: body.toolName, decision });
  });

  app.get<{ Params: ToolParams }>("/waggle/v1/tools/:toolName", async (request, reply) => {
    const tool = await services.tools.get(request.params.toolName);
    if (tool === undefined) {
      return reply.code(404).send({ error: "tool_not_found", toolName: request.params.toolName });
    }
    return tool;
  });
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
    {
      source: "agent_package",
      id: runPermissionBoundary.packageId,
      summary: `AgentPackage declares run tool access for ${toolName}`
    },
    {
      source: "tool_definition",
      id: toolName,
      summary: `ToolDefinition metadata participates in permission evaluation: ${reason}`
    },
    {
      source: "deployment_policy",
      id: runPermissionBoundary.boundaryId,
      summary: "RunPermissionBoundary is the authoritative per-run execution boundary"
    }
  ];
  if (runPermissionBoundary.askTools.length > 0) {
    rules.push({ source: "confirmation_policy", id: runPermissionBoundary.boundaryId, summary: "askTools and confirmation rules require product-owned confirmation when matched" });
  }
  return rules;
}
