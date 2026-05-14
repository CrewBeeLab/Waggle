import { PermissionDecision, RiskLevel } from "./contracts.js";
import { isCapabilityTokenExpired } from "./capabilityToken.js";
import { isProtectedTool, matchToolPattern, validateToolDefinition } from "./toolRegistry.js";

function decision(decisionValue, reason, details = {}) {
  return Object.freeze({ decision: decisionValue, reason, details });
}

export function evaluateToolCall({ capabilityToken, toolDefinition, request, now = new Date() }) {
  const toolName = request?.toolName;

  if (typeof toolName !== "string" || toolName.length === 0) {
    return decision(PermissionDecision.DENY, "invalid_tool_request");
  }

  if (!capabilityToken || capabilityToken.kind !== "CapabilityToken") {
    return decision(PermissionDecision.DENY, "missing_or_invalid_capability_token", { toolName });
  }

  if (isCapabilityTokenExpired(capabilityToken, now)) {
    return decision(PermissionDecision.DENY, "capability_token_expired", { toolName });
  }

  if (request.agentId && request.agentId !== capabilityToken.agentId) {
    return decision(PermissionDecision.DENY, "agent_mismatch", { toolName });
  }

  if (request.mode && request.mode !== capabilityToken.mode) {
    return decision(PermissionDecision.DENY, "mode_mismatch", { toolName });
  }

  if (request.workspaceId && request.workspaceId !== capabilityToken.workspaceId) {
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

  if ([RiskLevel.HIGH, RiskLevel.CRITICAL, RiskLevel.SYSTEM].includes(toolDefinition.riskLevel) && toolDefinition.confirmationRequired !== true) {
    return decision(PermissionDecision.DENY, "high_risk_tool_requires_confirmation_policy", { toolName });
  }

  if (toolDefinition.confirmationRequired === true) {
    return decision(PermissionDecision.ASK, "confirmation_required", { toolName, riskLevel: toolDefinition.riskLevel });
  }

  return decision(PermissionDecision.ALLOW, "allowed_by_capability_token_and_tool_policy", { toolName });
}
