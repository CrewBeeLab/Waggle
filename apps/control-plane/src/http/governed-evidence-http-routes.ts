import { createHash } from "node:crypto";
import type { GovernedEvidenceDetail, GovernedEvidenceOutcome, GovernedEvidenceStage, GovernedEvidenceSummary, GovernedEvidenceValidationStatus, GovernedRunEvidenceResponse, JsonObject, RunTraceEvent } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance } from "fastify";
import type { ControlPlaneServices } from "../services.js";

const defaultLimit = 20;
const maximumLimit = 50;

interface GovernedEvidenceQuery { readonly actorRef?: string; readonly limit?: string; readonly cursor?: string }

export function registerGovernedEvidenceHttpRoutes(input: { readonly app: FastifyInstance; readonly services: ControlPlaneServices }): void {
  input.app.get<{ Params: { readonly runId: string }; Querystring: GovernedEvidenceQuery }>("/waggle/v1/runs/:runId/governed-evidence", async (request, reply) => {
    const limit = readLimit(request.query.limit);
    if (limit === undefined || (request.query.actorRef !== undefined && request.query.actorRef.trim().length === 0)) {
      return reply.code(400).send({ error: "invalid_governed_evidence_request" });
    }
    const result = await createGovernedRunEvidence(input.services, request.params.runId, {
      ...(request.query.actorRef === undefined ? {} : { actorRef: request.query.actorRef }),
      ...(request.query.cursor === undefined ? {} : { cursor: request.query.cursor }),
      limit
    });
    if (result.status === "error") return reply.code(result.statusCode).send({ error: result.error });
    return result.value;
  });
}

export async function createGovernedRunEvidence(
  services: ControlPlaneServices,
  runId: string,
  input: { readonly actorRef?: string; readonly limit: number; readonly cursor?: string }
): Promise<{ readonly status: "ok"; readonly value: GovernedRunEvidenceResponse } | { readonly status: "error"; readonly statusCode: 400 | 403 | 404 | 410; readonly error: string }> {
  const run = await services.runs.get(runId);
  if (run === undefined || run.projectId === undefined) return { status: "error", statusCode: 404, error: "run_not_found" };
  const [project, session] = await Promise.all([
    services.storage.repositories.projects.get(run.projectId),
    services.storage.repositories.agentSessions.get(run.sessionId)
  ]);
  if (project === undefined || session === undefined || session.projectId !== run.projectId) return { status: "error", statusCode: 404, error: "run_not_found" };
  if (input.actorRef !== undefined && (run.actorUserId !== input.actorRef || session.actorUserId !== input.actorRef)) return { status: "error", statusCode: 403, error: "denied" };
  if (project.status !== "active" || session.status === "archived") return { status: "error", statusCode: 410, error: "governed_evidence_gone" };

  const [trace, decisions, operations, snapshots] = await Promise.all([
    services.runEvidence.listTraceEvents(runId),
    services.runEvidence.listPermissionDecisions(runId),
    services.runEvidence.listWorkspaceFileOperations(runId),
    services.runEvidence.listWorkspaceDiffSnapshots(runId)
  ]);
  const details = buildDetails(runId, run.projectId, run.status, run.createdAt, trace, decisions, operations, snapshots);
  const offset = decodeCursor(input.cursor, runId, input.actorRef, details.length);
  if (offset === undefined) return { status: "error", statusCode: 400, error: "governed_evidence_cursor_invalid" };
  const page = details.slice(offset, offset + input.limit);
  const nextOffset = offset + page.length;
  const truncated = nextOffset < details.length;
  const status = publicOutcome(run.status);
  const summary = buildSummary(status, details);
  const availableAt = details.at(-1)?.occurredAt ?? run.updatedAt ?? run.createdAt;
  return {
    status: "ok",
    value: {
      schemaVersion: "waggle.governed_evidence.v1",
      capability: { id: "governed_run_evidence", version: "v1" },
      scope: { projectId: run.projectId, sessionId: run.sessionId, runId: run.id },
      status,
      createdAt: run.createdAt,
      availableAt,
      availability: isTerminal(status) ? "complete" : "partial",
      summary,
      details: page,
      detailCount: details.length,
      truncated,
      ...(truncated ? { nextCursor: encodeCursor(runId, input.actorRef, nextOffset) } : {}),
      retention: { mode: "project_lifecycle", projectStatus: "active" },
      redaction: { secretsIncluded: false, promptsIncluded: false, rawTraceIncluded: false, toolPayloadsIncluded: false, fileContentIncluded: false, internalExecutionIdsIncluded: false }
    }
  };
}

function buildDetails(runId: string, projectId: string, runStatus: string, createdAt: string, trace: readonly RunTraceEvent[], decisions: readonly { readonly decision: string; readonly createdAt: string }[], operations: readonly any[], snapshots: readonly any[]): GovernedEvidenceDetail[] {
  const details: GovernedEvidenceDetail[] = [];
  const stages = new Map<GovernedEvidenceStage, GovernedEvidenceDetail>();
  stages.set("accepted", { kind: "stage", stage: "accepted", status: "passed", occurredAt: createdAt });
  for (const event of trace) {
    const stage = stageForEvent(event.type);
    if (stage !== undefined) stages.set(stage, { kind: "stage", stage, status: detailStatusForEvent(event.type), occurredAt: event.timestamp });
  }
  details.push(...stages.values());

  const outcome = publicOutcome(runStatus);
  details.push({ kind: "verification", category: "runtime_result", status: validationForOutcome(outcome), count: 1, occurredAt: terminalTimestamp(trace) ?? createdAt });
  const toolTerminals = trace.filter((event) => ["tool.call.completed", "tool.call.failed", "tool.call.denied"].includes(event.type));
  if (toolTerminals.length > 0) details.push({ kind: "verification", category: "tool_execution", status: toolTerminals.some((event) => event.type === "tool.call.failed") ? "failed" : "passed", count: toolTerminals.length, occurredAt: toolTerminals.at(-1)?.timestamp ?? createdAt });

  const approval = approvalCounts(trace);
  for (const [outcomeValue, count] of [["approved", approval.approved], ["denied", approval.denied], ["pending", approval.pending]] as const) {
    if (count > 0) details.push({ kind: "decision", category: "approval", outcome: outcomeValue, count, occurredAt: approval.occurredAt ?? createdAt });
  }
  const policy = policyCounts(decisions);
  for (const [outcomeValue, count] of [["allowed", policy.allowed], ["confirmation_required", policy.confirmationRequired], ["denied", policy.denied]] as const) {
    if (count > 0) details.push({ kind: "decision", category: "policy", outcome: outcomeValue, count, occurredAt: policy.occurredAt ?? createdAt });
  }

  const artifacts = operations.filter((operation) => operation.operation === "artifact" && operation.decision === "allow");
  for (const operation of artifacts) {
    details.push({ kind: "artifact", resource: "project_artifact_center", artifactKind: artifactKind(operation.artifactKind), status: "available", occurredAt: operation.createdAt });
  }
  if (artifacts.length > 0) details.push({ kind: "verification", category: "artifact_integrity", status: artifacts.every((operation) => typeof operation.afterHash === "string") ? "passed" : "not_available", count: artifacts.length, occurredAt: artifacts.at(-1)?.createdAt ?? createdAt });
  for (const snapshot of snapshots) details.push({ kind: "change", resource: "run_changes", status: "available", occurredAt: snapshot.createdAt });
  if (snapshots.length > 0) details.push({ kind: "verification", category: "change_review", status: approval.approved > 0 ? "passed" : "not_available", count: snapshots.length, occurredAt: snapshots.at(-1)?.createdAt ?? createdAt });
  return details.sort((left, right) => left.occurredAt.localeCompare(right.occurredAt) || detailOrder(left.kind) - detailOrder(right.kind) || JSON.stringify(left).localeCompare(JSON.stringify(right)));
}

function buildSummary(outcome: GovernedEvidenceOutcome, details: readonly GovernedEvidenceDetail[]): GovernedEvidenceSummary {
  const approvalCounts = { required: 0, approved: 0, denied: 0, pending: 0 };
  const policyCountsValue = { allowed: 0, confirmationRequired: 0, denied: 0 };
  for (const detail of details) {
    if (detail.kind === "decision" && detail.category === "approval") {
      approvalCounts.required += detail.count;
      if (detail.outcome === "approved") approvalCounts.approved += detail.count;
      if (detail.outcome === "denied") approvalCounts.denied += detail.count;
      if (detail.outcome === "pending") approvalCounts.pending += detail.count;
    }
    if (detail.kind === "decision" && detail.category === "policy") {
      if (detail.outcome === "allowed") policyCountsValue.allowed += detail.count;
      if (detail.outcome === "confirmation_required") policyCountsValue.confirmationRequired += detail.count;
      if (detail.outcome === "denied") policyCountsValue.denied += detail.count;
    }
  }
  return { outcome, validation: validationForOutcome(outcome), stageCount: details.filter((detail) => detail.kind === "stage").length, approvalCounts, policyCounts: policyCountsValue, artifactCount: details.filter((detail) => detail.kind === "artifact").length, changeCount: details.filter((detail) => detail.kind === "change").length };
}

function approvalCounts(trace: readonly RunTraceEvent[]) {
  const required = new Set<string>(); const decided = new Map<string, string>(); let occurredAt: string | undefined;
  for (const event of trace) {
    const id = readString(event.payload, "confirmationId") ?? readString(event.payload, "proposalId");
    if (id === undefined) continue;
    if (event.type === "confirmation.required") required.add(id);
    if (event.type === "confirmation.recorded" || event.type === "confirmation.resolved") decided.set(id, readString(event.payload, "decision") ?? "approved");
    occurredAt = event.timestamp;
  }
  let approved = 0; let denied = 0;
  for (const decision of decided.values()) decision.includes("deny") ? denied += 1 : approved += 1;
  return { approved, denied, pending: [...required].filter((id) => !decided.has(id)).length, occurredAt };
}

function policyCounts(decisions: readonly { readonly decision: string; readonly createdAt: string }[]) {
  return { allowed: decisions.filter((item) => item.decision === "allow").length, confirmationRequired: decisions.filter((item) => item.decision === "ask").length, denied: decisions.filter((item) => item.decision === "deny").length, occurredAt: decisions.at(-1)?.createdAt };
}

function stageForEvent(type: string): GovernedEvidenceStage | undefined {
  if (["run.session_resolved", "run.package_loaded", "run.permission_boundary_compiled", "run.context_packed", "run.worker_scheduled"].includes(type)) return "preparing";
  if (type === "run.started" || type.startsWith("model.")) return "executing";
  if (type.startsWith("tool.")) return "governed_tool_use";
  if (type === "confirmation.required" || type === "run.waiting_for_confirmation") return "waiting_for_approval";
  if (type === "message.completed") return "finalizing";
  if (["run.succeeded", "run.failed", "run.cancelled", "run.expired"].includes(type)) return "terminal";
  return undefined;
}

function detailStatusForEvent(type: string): "passed" | "failed" | "denied" { return type.includes("failed") ? "failed" : type.includes("denied") ? "denied" : "passed"; }
function terminalTimestamp(trace: readonly RunTraceEvent[]) { return trace.findLast((event) => ["run.succeeded", "run.failed", "run.cancelled", "run.expired"].includes(event.type))?.timestamp; }
function publicOutcome(status: string): GovernedEvidenceOutcome { return status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired" ? status : "pending"; }
function validationForOutcome(outcome: GovernedEvidenceOutcome): GovernedEvidenceValidationStatus { return outcome === "pending" ? "pending" : outcome === "succeeded" ? "passed" : outcome === "failed" ? "failed" : "not_available"; }
function isTerminal(outcome: GovernedEvidenceOutcome) { return outcome !== "pending"; }
function artifactKind(value: unknown): "document" | "data" | "image" | "archive" | "binary" | "unknown" { return value === "document" || value === "data" || value === "image" || value === "archive" || value === "binary" ? value : "unknown"; }
function detailOrder(kind: GovernedEvidenceDetail["kind"]) { return ["stage", "verification", "decision", "artifact", "change"].indexOf(kind); }
function readString(value: JsonObject, key: string) { const found = value[key]; return typeof found === "string" && found.length > 0 ? found : undefined; }
function readLimit(value: string | undefined) { if (value === undefined) return defaultLimit; if (!/^[1-9][0-9]*$/u.test(value)) return undefined; const parsed = Number(value); return Number.isSafeInteger(parsed) && parsed <= maximumLimit ? parsed : undefined; }
function cursorScope(runId: string, actorRef: string | undefined) { return createHash("sha256").update(`${runId}\0${actorRef ?? ""}`).digest("hex").slice(0, 24); }
function encodeCursor(runId: string, actorRef: string | undefined, offset: number) { return Buffer.from(JSON.stringify({ v: 1, s: cursorScope(runId, actorRef), o: offset }), "utf8").toString("base64url"); }
function decodeCursor(cursor: string | undefined, runId: string, actorRef: string | undefined, length: number) { if (cursor === undefined) return 0; try { const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); return value.v === 1 && value.s === cursorScope(runId, actorRef) && Number.isSafeInteger(value.o) && value.o >= 0 && value.o <= length ? value.o : undefined; } catch { return undefined; } }
