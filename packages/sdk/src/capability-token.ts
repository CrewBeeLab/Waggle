export interface CapabilityToken {
  kind: "CapabilityToken";
  tokenId: string;
  runId: string;
  agentId: string;
  mode: string;
  workspaceId: string;
  actorUserId: string;
  allowedTools: string[];
  deniedTools: string[];
  issuedAt: string;
  expiresAt: string;
}
