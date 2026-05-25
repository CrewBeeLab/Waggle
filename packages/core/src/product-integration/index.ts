export const productIntegrationResponsibilities = [
  "define product tool namespace",
  "define product tool provider authentication boundary",
  "define callback protocol",
  "define product context protocol",
  "define product-owned confirmation bridge",
  "define data boundary"
] as const;

export const productIntegrationContractPlan = {
  unit: "ProductIntegration",
  ownsProductAccessContract: true,
  businessDataOwner: "product_backend",
  finalBusinessWriteOwner: "product_backend",
  agentReceivesProductServiceCredential: false,
  implementationStatus: "contract_skeleton"
} as const;

export function validateProductIntegrationManifest(manifest: unknown): string[] {
  const record = typeof manifest === "object" && manifest !== null ? manifest as Record<string, unknown> : undefined;
  const errors: string[] = [];

  if (typeof record?.productId !== "string" || record.productId.length === 0) {
    errors.push("ProductIntegration productId must be a non-empty string");
  }

  const toolProvider = typeof record?.toolProvider === "object" && record.toolProvider !== null ? record.toolProvider as Record<string, unknown> : undefined;
  if (!Array.isArray(toolProvider?.allowedToolNamespaces) || toolProvider.allowedToolNamespaces.length === 0) {
    errors.push("ProductIntegration toolProvider.allowedToolNamespaces must be a non-empty array");
  }

  const dataBoundary = typeof record?.dataBoundary === "object" && record.dataBoundary !== null ? record.dataBoundary as Record<string, unknown> : undefined;
  if (dataBoundary?.beeLoopMayStoreBusinessObjects !== false) {
    errors.push("ProductIntegration dataBoundary.beeLoopMayStoreBusinessObjects must be false");
  }

  return errors;
}

export interface ProductIntegrationToolPolicyDefinition {
  readonly name: string;
  readonly directBusinessWrite: boolean;
}

export function isToolAllowedByProductIntegration(toolName: string, productIntegration: { readonly toolProvider: { readonly allowedToolNamespaces: readonly string[] } }): boolean {
  return productIntegration.toolProvider.allowedToolNamespaces.some((namespace) => toolName.startsWith(namespace));
}

export function validateToolRegistryAgainstProductIntegration(toolDefinitions: readonly ProductIntegrationToolPolicyDefinition[], productIntegration: {
  readonly toolProvider: { readonly allowedToolNamespaces: readonly string[] };
  readonly confirmationBridge: { readonly requiredForEffects: readonly string[] };
}): string[] {
  const errors: string[] = [];

  for (const toolDefinition of toolDefinitions) {
    if (!isToolAllowedByProductIntegration(toolDefinition.name, productIntegration)) {
      errors.push(`tool is outside ProductIntegration allowed namespaces: ${toolDefinition.name}`);
    }
    if (toolDefinition.directBusinessWrite && !productIntegration.confirmationBridge.requiredForEffects.includes("directBusinessWrite")) {
      errors.push(`direct business write tool must be product-confirmed by ProductIntegration: ${toolDefinition.name}`);
    }
  }

  return errors;
}
