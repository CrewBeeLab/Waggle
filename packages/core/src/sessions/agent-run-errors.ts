import type { PackageRef } from "@crewbeelab/waggle-sdk";

export class AgentSessionNotFoundError extends Error {
  constructor(readonly sessionId: string) {
    super(`AgentSession not found: ${sessionId}`);
    this.name = "AgentSessionNotFoundError";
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

export class ProductIntegrationDisabledError extends Error {
  constructor(readonly productId: string) {
    super(`ProductIntegration is disabled: ${productId}`);
    this.name = "ProductIntegrationDisabledError";
  }
}
