export const contextSectionIds = [
  "system_safety_policy",
  "permission_policy",
  "product_integration_policy",
  "agent_package_prompt",
  "current_user_instruction",
  "product_business_context",
  "session_summary",
  "approved_long_term_memory",
  "recent_tool_results"
] as const;

export type ContextSectionId = typeof contextSectionIds[number];

export const contextSectionDisplayNames = Object.freeze({
  system_safety_policy: "System Safety Policy",
  permission_policy: "Permission Policy",
  product_integration_policy: "ProductIntegration Policy",
  agent_package_prompt: "Agent Package Prompt",
  current_user_instruction: "Current User Instruction",
  product_business_context: "Product Business Context",
  session_summary: "Session Summary",
  approved_long_term_memory: "Relevant Long-term Memory",
  recent_tool_results: "Tool Results"
} satisfies Record<ContextSectionId, string>);

export const contextSectionDisplayOrder = Object.freeze(contextSectionIds.map((sectionId) => contextSectionDisplayNames[sectionId]));

export function contextSectionDisplayName(sectionId: ContextSectionId): string {
  return contextSectionDisplayNames[sectionId];
}
