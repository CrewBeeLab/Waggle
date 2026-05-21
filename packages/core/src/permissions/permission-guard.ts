import type { CapabilityToken, ToolDefinition } from "@crewbeelab/beeloop-sdk";
import { isCapabilityTokenExpired } from "../capability/capability-token.js";
import { PermissionDecision, RiskLevel, type PermissionDecisionValue, type RiskLevelValue } from "../contracts/index.js";
import { isJsonRecord } from "../json/json-contract.js";
import { isProtectedTool, matchToolPattern, validateToolDefinition } from "../registry/tool-registry.js";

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
  capabilityToken: CapabilityToken | null;
  toolDefinition?: ToolDefinition;
  request?: ToolCallPermissionRequest | null;
  now?: Date | string;
}

function isCapabilityToken(value: unknown): value is CapabilityToken {
  if (!isJsonRecord(value)) {
    return false;
  }

  return value.kind === "CapabilityToken";
}

function createPermissionGuardDecision(decisionValue: PermissionDecisionValue, reason: string, details: Record<string, unknown> = {}): PermissionGuardDecision {
  return Object.freeze({ decision: decisionValue, reason, details: Object.freeze({ ...details }) });
}

const confirmationRequiredRiskLevels: readonly RiskLevelValue[] = [RiskLevel.HIGH, RiskLevel.CRITICAL, RiskLevel.SYSTEM];

export function evaluateToolCall({ capabilityToken, toolDefinition, request, now = new Date() }: EvaluateToolCallInput): PermissionGuardDecision {
  const toolName = request?.toolName;

  if (typeof toolName !== "string" || toolName.length === 0) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "invalid_tool_request");
  }

  if (!isCapabilityToken(capabilityToken)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "missing_or_invalid_capability_token", { toolName });
  }

  if (isCapabilityTokenExpired(capabilityToken, now)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "capability_token_expired", { toolName });
  }

  if (typeof request?.packageId === "string" && request.packageId !== capabilityToken.packageId) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "package_mismatch", { toolName });
  }

  if (typeof request?.sessionId === "string" && request.sessionId !== capabilityToken.sessionId) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "session_mismatch", { toolName });
  }

  if (typeof request?.workspaceId === "string" && request.workspaceId !== capabilityToken.workspaceId) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "workspace_mismatch", { toolName });
  }

  if (isProtectedTool(toolName)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "protected_tool_family", { toolName });
  }

  if (capabilityToken.deniedTools.some((pattern) => matchToolPattern(toolName, pattern))) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "capability_token_denies_tool", { toolName });
  }

  if (!capabilityToken.allowedTools.includes(toolName)) {
    return createPermissionGuardDecision(PermissionDecision.DENY, "capability_token_missing_tool", { toolName });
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

  return createPermissionGuardDecision(PermissionDecision.ALLOW, "allowed_by_capability_token_and_tool_policy", { toolName });
}
