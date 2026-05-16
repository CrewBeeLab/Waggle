import type { JsonObject } from "./json.js";

export interface MemoryRecord {
  id: string;
  scope: "run" | "session" | "user" | "workspace" | "agent" | "package";
  ownerUserId?: string;
  workspaceId?: string;
  agentId?: string;
  content: string;
  sourceType: "chat_summary" | "user_confirmed" | "tool_result" | "manual";
  sourceRef?: string;
  confidence: number;
  sensitivity: "normal" | "sensitive" | "secret";
  embeddingId?: string;
  embedding?: number[];
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  deletedAt?: string;
  accessPolicy: JsonObject;
}
