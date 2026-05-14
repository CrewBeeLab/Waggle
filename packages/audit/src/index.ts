export const auditEventFamilies = [
  "agent_run",
  "package_load",
  "tool_allow_ask_deny",
  "tool_input_output_summary",
  "memory_recall",
  "memory_write_proposal",
  "capability_token_issued",
  "permission_policy_match",
  "sandbox_lifecycle",
  "package_proposal",
  "eval_result",
  "release_approval",
  "admin_config_change"
] as const;

export const auditBoundaries = {
  infrastructureAuditOwner: "beeloop",
  businessAuditOwner: "product_backend",
  planbeeBusinessWritesAuditedBy: "planbee_backend"
} as const;
