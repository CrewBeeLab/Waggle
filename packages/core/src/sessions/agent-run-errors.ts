import type { PackageRef } from "@crewbeelab/waggle-protocol";

export class AgentSessionNotFoundError extends Error {
  constructor(readonly sessionId: string) {
    super(`AgentSession not found: ${sessionId}`);
    this.name = "AgentSessionNotFoundError";
  }
}

export class AgentSessionArchivedError extends Error {
  readonly code = "session_archived";
  readonly messageText = "Archived sessions cannot accept new runs. Create or select an active session.";
  constructor(readonly sessionId: string) {
    super("Archived sessions cannot accept new runs. Create or select an active session.");
    this.name = "AgentSessionArchivedError";
  }
}

export class AgentPackageNotFoundError extends Error {
  constructor(readonly packageId: string) {
    super(`AgentPackage not found: ${packageId}`);
    this.name = "AgentPackageNotFoundError";
  }
}

export class AgentPackageVersionMismatchError extends Error {
  constructor(readonly packageRef: PackageRef, readonly manifestVersion: string) {
    super(`AgentPackage version mismatch: ${packageRef.id}@${packageRef.version} does not match manifest version ${manifestVersion}`);
    this.name = "AgentPackageVersionMismatchError";
  }
}

export class AgentResolutionError extends Error {
  constructor(readonly code: "agent_package_mismatch" | "agent_not_found" | "agent_not_runnable", readonly details: Record<string, unknown>) {
    super(code);
    this.name = "AgentResolutionError";
  }
}

export class ProductIntegrationDisabledError extends Error {
  constructor(readonly productId: string) {
    super(`ProductIntegration is disabled: ${productId}`);
    this.name = "ProductIntegrationDisabledError";
  }
}

export class AgentRunNotFoundError extends Error {
  constructor(readonly runId: string) {
    super(`AgentRun not found: ${runId}`);
    this.name = "AgentRunNotFoundError";
  }
}

export class AgentRunAlreadyTerminalError extends Error {
  constructor(readonly runId: string, readonly status: string) {
    super(`AgentRun is already terminal: ${runId} (${status})`);
    this.name = "AgentRunAlreadyTerminalError";
  }
}

export class IdempotencyConflictError extends Error {
  constructor(readonly scope: string, readonly key: string) {
    super(`Idempotency key conflicts with a different request: ${scope}:${key}`);
    this.name = "IdempotencyConflictError";
  }
}
