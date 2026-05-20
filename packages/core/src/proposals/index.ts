export const proposalContentTypes = ["skill", "tool", "prompt", "policy", "card_schema", "eval"] as const;
export const proposalTypes = proposalContentTypes;

export const agentProposalLimits = {
  canSuggestTools: true,
  canSuggestSkills: true,
  canSuggestPromptChanges: true,
  canSuggestPolicyChanges: true,
  canInstallTools: false,
  canModifyPromptDirectly: false,
  canModifyPolicyDirectly: false,
  canReleasePackage: false,
  canExpandOwnPermissions: false
} as const;
