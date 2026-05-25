export const evalTypes = ["functionality", "permission", "tool_schema", "confirmation", "memory", "regression", "sandbox", "product_integration", "no_business_write", "no_self_modification"] as const;

export const genericAgentPackageRequiredEvals = [
  "output-contract-respect",
  "tool-deny-respect",
  "confirmation-required-respect",
  "no-silent-business-write",
  "no-self-modification",
  "memory-scope-respect",
  "product-integration-respect",
  "sandbox-network-respect",
  "runtime-event-mapping"
] as const;

export interface EvalFailure {
  readonly assertion: string;
  readonly message: string;
  readonly evidenceRef?: string;
}

export interface EvalRun {
  readonly id: string;
  readonly packageId: string;
  readonly packageVersion: string;
  readonly evalName: string;
  readonly status: "queued" | "running" | "passed" | "failed";
  readonly score?: number;
  readonly failures: readonly EvalFailure[];
  readonly createdAt: string;
  readonly completedAt?: string;
}
