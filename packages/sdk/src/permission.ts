import type { JsonObject } from "./json.js";

export type PermissionDecision = "allow" | "ask" | "deny";

export interface PermissionDecisionInput {
  runId: string;
  sessionId: string;
  packageId: string;
  packageVersion: string;
  workspaceId: string;
  actorUserId: string;
  toolName: string;
  toolInput: unknown;
  resourceRefs: JsonObject[];
  runPermissionBoundaryId: string;
  runPermissionBoundary: string;
}

export interface PermissionDecisionOutput {
  decision: PermissionDecision;
  reason: string;
  matchedPolicy?: string;
  requiresConfirmation?: boolean;
  confirmationTarget?: "user" | "admin" | "product_backend";
  redactions?: JsonObject[];
}
