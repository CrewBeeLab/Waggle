export * from "./permission-guard.js";
export * from "./run-permission-boundary.js";

export const permissionDecisionFlow = [
  "validate run exists and is not expired",
  "validate RunPermissionBoundary",
  "validate packageId, sessionId, and packageVersion",
  "validate tool registration",
  "validate package manifest allows tool",
  "validate workspace policy",
  "validate actor user delegated scope",
  "validate resource scope",
  "validate input schema",
  "validate risk level",
  "validate confirmation policy",
  "return allow, ask, or deny",
  "write permission audit"
] as const;

export const permissionDefaults = {
  defaultDecision: "deny",
  highRiskWithoutConfirmation: "deny",
  protectedToolFamily: "deny",
  expiredRunPermissionBoundary: "deny"
} as const;
