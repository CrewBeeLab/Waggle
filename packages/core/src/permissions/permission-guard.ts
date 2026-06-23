import type { RunPermissionBoundary, ToolDefinition } from "@crewbeelab/waggle-protocol";
import { PermissionDecision, RiskLevel, type PermissionDecisionValue, type RiskLevelValue } from "../contracts/index.js";
import { isJsonRecord } from "../json/json-contract.js";
import { isGovernedBuiltinShellToolDefinition, isProtectedTool, matchToolPattern, validateToolDefinition } from "../registry/tool-registry.js";
import { isRunPermissionBoundaryExpired } from "./run-permission-boundary.js";

export interface ToolCallPermissionRequest {
  toolName?: unknown;
  packageId?: unknown;
  sessionId?: unknown;
  workspaceId?: unknown;
}

export interface PermissionGuardDecision {
  decision: PermissionDecisionValue;
  reason: string;
  details: Readonly<Record<string, unknown>>;
}

export interface EvaluateToolCallInput {
  runPermissionBoundary: RunPermissionBoundary | null;
  toolDefinition?: ToolDefinition;
  request?: ToolCallPermissionRequest | null;
  now?: Date | string;
}

function isRunPermissionBoundary(value: unknown): value is RunPermissionBoundary {
  if (!isJsonRecord(value)) {
    return false;
  }

  return value.kind === "RunPermissionBoundary";
}

function createPermissionGuardDecision(decisionValue: PermissionDecisionValue, reason: string, details: Record<string, unknown> = {}): PermissionGuardDecision {
  return Object.freeze({ decision: decisionValue, reason, details: Object.freeze({ ...details }) });
}

const confirmationRequiredRiskLevels: readonly RiskLevelValue[] = [RiskLevel.HIGH, RiskLevel.CRITICAL, RiskLevel.SYSTEM];

export function evaluateToolCall({ runPermissionBoundary, toolDefinition, request, now = new Date() }: EvaluateToolCallInput): PermissionGuardDecision {
  const toolName = request?.toolName;

  if (typeof toolName !== "string" || toolName.length === 0) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "invalid_tool_request");
  }

  if (!isRunPermissionBoundary(runPermissionBoundary)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "missing_or_invalid_run_permission_boundary", { toolName });
  }

  if (isRunPermissionBoundaryExpired(runPermissionBoundary, now)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "run_permission_boundary_expired", { toolName });
  }

  if (typeof request?.packageId === "string" && request.packageId !== runPermissionBoundary.packageId) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "package_mismatch", { toolName });
  }

  if (typeof request?.sessionId === "string" && request.sessionId !== runPermissionBoundary.sessionId) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "session_mismatch", { toolName });
  }

  if (typeof request?.workspaceId === "string" && request.workspaceId !== runPermissionBoundary.workspaceId) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "workspace_mismatch", { toolName });
  }

  if (isProtectedTool(toolName) && !isAllowedGovernedShellTool(toolName, toolDefinition, runPermissionBoundary)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "protected_tool_family", { toolName });
  }

  if (runPermissionBoundary.deniedTools.some((pattern) => matchToolPattern(toolName, pattern))) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "run_permission_boundary_denies_tool", { toolName });
  }

  if (!runPermissionBoundary.allowedTools.includes(toolName)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "run_permission_boundary_missing_tool", { toolName });
  }

  if (runPermissionBoundary.askTools.some((pattern) => matchToolPattern(toolName, pattern))) {
    return createPermissionGuardDecision(PermissionDecision.ASK, "run_permission_boundary_requires_confirmation", { toolName });
  }

  if (!toolDefinition) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "unknown_tool_definition", { toolName });
  }

  const toolErrors = validateToolDefinition(toolDefinition);
  if (toolErrors.length > 0) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "invalid_tool_definition", { toolName, toolErrors });
  }

  if (toolDefinition.name !== toolName) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "tool_definition_name_mismatch", { toolName, definitionName: toolDefinition.name });
  }

  if (confirmationRequiredRiskLevels.includes(toolDefinition.riskLevel) && toolDefinition.confirmationRequired !== true) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "high_risk_tool_requires_confirmation_policy", { toolName });
  }

  if (toolDefinition.confirmationRequired === true) {
    return createPermissionGuardDecision(PermissionDecision.ASK, "confirmation_required", { toolName, riskLevel: toolDefinition.riskLevel });
  }

  return createPermissionGuardDecision(PermissionDecision.ALLOW, "allowed_by_run_permission_boundary_and_tool_policy", { toolName });
}

function isAllowedGovernedShellTool(toolName: string, toolDefinition: ToolDefinition | undefined, runPermissionBoundary: RunPermissionBoundary): boolean {
  return toolName === "shell.exec" &&
    isGovernedBuiltinShellToolDefinition(toolDefinition) &&
    runPermissionBoundary.allowedTools.includes(toolName) &&
    !runPermissionBoundary.deniedTools.some((pattern) => matchToolPattern(toolName, pattern));
}
