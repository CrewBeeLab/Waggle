import type { CapabilityToken, ToolDefinition } from "@crewbeelab/beeloop-sdk";
import { isCapabilityTokenExpired } from "./capabilityToken.js";
import { PermissionDecision, RiskLevel, type PermissionDecisionValue, type RiskLevelValue } from "./contracts.js";
import { isProtectedTool, matchToolPattern, validateToolDefinition } from "./toolRegistry.js";

export interface ToolCallPermissionRequest {
  toolName?: unknown;
  agentId?: unknown;
  mode?: unknown;
  workspaceId?: unknown;
}

export interface PermissionGuardDecision {
  decision: PermissionDecisionValue;
  reason: string;
  details: Readonly<Record<string, unknown>>;
}

export interface EvaluateToolCallInput {
  capabilityToken?: CapabilityToken | null;
  toolDefinition?: ToolDefinition;
  request?: ToolCallPermissionRequest | null;
  now?: Date | string;
}

function isCapabilityToken(value: unknown): value is CapabilityToken {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const token = value as Partial<CapabilityToken>;
  return (
    token.kind === "CapabilityToken" &&
    typeof token.agentId === "string" &&
    typeof token.mode === "string" &&
    typeof token.workspaceId === "string" &&
    Array.isArray(token.allowedTools) &&
    token.allowedTools.every((toolName) => typeof toolName === "string") &&
    Array.isArray(token.deniedTools) &&
    token.deniedTools.every((pattern) => typeof pattern === "string") &&
    typeof token.expiresAt === "string"
  );
}

function decision(decisionValue: PermissionDecisionValue, reason: string, details: Record<string, unknown> = {}): PermissionGuardDecision {
  return Object.freeze({ decision: decisionValue, reason, details: Object.freeze({ ...details }) });
}

const confirmationRequiredRiskLevels: readonly RiskLevelValue[] = [RiskLevel.HIGH, RiskLevel.CRITICAL, RiskLevel.SYSTEM];

export function evaluateToolCall({ capabilityToken, toolDefinition, request, now = new Date() }: EvaluateToolCallInput): PermissionGuardDecision {
  const toolName = request?.toolName;

  if (typeof toolName !== "string" || toolName.length === 0) {
    return decision(PermissionDecision.DENY, "invalid_tool_request");
  }

  if (!isCapabilityToken(capabilityToken)) {
    return decision(PermissionDecision.DENY, "missing_or_invalid_capability_token", { toolName });
  }

  if (isCapabilityTokenExpired(capabilityToken, now)) {
    return decision(PermissionDecision.DENY, "capability_token_expired", { toolName });
  }

  if (typeof request?.agentId === "string" && request.agentId !== capabilityToken.agentId) {
    return decision(PermissionDecision.DENY, "agent_mismatch", { toolName });
  }

  if (typeof request?.mode === "string" && request.mode !== capabilityToken.mode) {
    return decision(PermissionDecision.DENY, "mode_mismatch", { toolName });
  }

  if (typeof request?.workspaceId === "string" && request.workspaceId !== capabilityToken.workspaceId) {
    return decision(PermissionDecision.DENY, "workspace_mismatch", { toolName });
  }

  if (isProtectedTool(toolName)) {
    return decision(PermissionDecision.DENY, "protected_tool_family", { toolName });
  }

  if (capabilityToken.deniedTools.some((pattern) => matchToolPattern(toolName, pattern))) {
    return decision(PermissionDecision.DENY, "capability_token_denies_tool", { toolName });
  }

  if (!capabilityToken.allowedTools.includes(toolName)) {
    return decision(PermissionDecision.DENY, "capability_token_missing_tool", { toolName });
  }

  if (!toolDefinition) {
    return decision(PermissionDecision.DENY, "unknown_tool_definition", { toolName });
  }

  const toolErrors = validateToolDefinition(toolDefinition);
  if (toolErrors.length > 0) {
    return decision(PermissionDecision.DENY, "invalid_tool_definition", { toolName, toolErrors });
  }

  if (toolDefinition.name !== toolName) {
    return decision(PermissionDecision.DENY, "tool_definition_name_mismatch", { toolName, definitionName: toolDefinition.name });
  }

  if (!toolDefinition.allowedAgents.includes(capabilityToken.agentId)) {
    return decision(PermissionDecision.DENY, "tool_disallows_agent", { toolName, agentId: capabilityToken.agentId });
  }

  if (!toolDefinition.allowedModes.includes(capabilityToken.mode)) {
    return decision(PermissionDecision.DENY, "tool_disallows_mode", { toolName, mode: capabilityToken.mode });
  }

  if (confirmationRequiredRiskLevels.includes(toolDefinition.riskLevel) && toolDefinition.confirmationRequired !== true) {
    return decision(PermissionDecision.DENY, "high_risk_tool_requires_confirmation_policy", { toolName });
  }

  if (toolDefinition.confirmationRequired === true) {
    return decision(PermissionDecision.ASK, "confirmation_required", { toolName, riskLevel: toolDefinition.riskLevel });
  }

  return decision(PermissionDecision.ALLOW, "allowed_by_capability_token_and_tool_policy", { toolName });
}
