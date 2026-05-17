export interface CapabilityToken {
  kind: "CapabilityToken";
  tokenId: string;
  runId: string;
  sessionId?: string;
  packageId: string;
  productId: string;
  workspaceId: string;
  actorUserId: string;
  packageVersion: string;
  allowedTools: string[];
  deniedTools: string[];
  issuedAt: string;
  expiresAt: string;
  nonce: string;
}
