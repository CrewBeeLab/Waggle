import type { JsonObject } from "./json.js";

export type PermissionDecision = "allow" | "ask" | "deny";

export interface PermissionDecisionInput {
  runId: string;
  agentId: string;
  mode: string;
  packageVersion: string;
  workspaceId: string;
  actorUserId: string;
  toolName: string;
  toolInput: unknown;
  resourceRefs: JsonObject[];
  capabilityToken: string;
}

export interface PermissionDecisionOutput {
  decision: PermissionDecision;
  reason: string;
  matchedPolicy?: string;
  requiresConfirmation?: boolean;
  confirmationTarget?: "user" | "admin" | "product_backend";
  redactions?: JsonObject[];
}
