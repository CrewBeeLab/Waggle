export function validateProductIntegrationManifest(manifest: unknown): string[] {
  const record = typeof manifest === "object" && manifest !== null ? manifest as Record<string, unknown> : undefined;
  const errors: string[] = [];

  if (typeof record?.productId !== "string" || record.productId.length === 0) {
    errors.push("ProductIntegration productId must be a non-empty string");
  }
  if (typeof record?.displayName !== "string" || record.displayName.length === 0) {
    errors.push("ProductIntegration displayName must be a non-empty string");
  }

  const toolProvider = typeof record?.toolProvider === "object" && record.toolProvider !== null ? record.toolProvider as Record<string, unknown> : undefined;
  if (toolProvider === undefined) {
    errors.push("ProductIntegration toolProvider must be an object");
  }
  if (toolProvider !== undefined && !["hmac", "mTLS", "service_token", "none"].includes(String(toolProvider.auth))) {
    errors.push("ProductIntegration toolProvider.auth must be hmac, mTLS, service_token, or none");
  }
  if (typeof toolProvider?.baseUrl !== "string" || toolProvider.baseUrl.length === 0) {
    errors.push("ProductIntegration toolProvider.baseUrl must be a non-empty string");
  }
  if (!Array.isArray(toolProvider?.allowedToolNamespaces) || toolProvider.allowedToolNamespaces.length === 0) {
    errors.push("ProductIntegration toolProvider.allowedToolNamespaces must be a non-empty array");
  } else if (!toolProvider.allowedToolNamespaces.every((namespace) => typeof namespace === "string" && namespace.length > 0)) {
    errors.push("ProductIntegration toolProvider.allowedToolNamespaces must contain non-empty strings");
  }
  if (typeof toolProvider?.timeoutMs !== "number" || toolProvider.timeoutMs <= 0) {
    errors.push("ProductIntegration toolProvider.timeoutMs must be a positive number");
  }

  const callback = typeof record?.callback === "object" && record.callback !== null ? record.callback as Record<string, unknown> : undefined;
  if (callback === undefined) {
    errors.push("ProductIntegration callback must be an object");
  } else {
    const protocol = String(callback.protocol);
    if (!["webhook", "sse", "polling", "none"].includes(protocol)) {
      errors.push("ProductIntegration callback.protocol must be webhook, sse, polling, or none");
    }
    if (!["hmac", "mTLS", "none"].includes(String(callback.auth))) {
      errors.push("ProductIntegration callback.auth must be hmac, mTLS, or none");
    }
    if (protocol !== "none" && (typeof callback.url !== "string" || callback.url.length === 0)) {
      errors.push("ProductIntegration callback.url must be a non-empty string when callback protocol is enabled");
    }
  }

  const contextProvider = typeof record?.contextProvider === "object" && record.contextProvider !== null ? record.contextProvider as Record<string, unknown> : undefined;
  if (!Array.isArray(contextProvider?.acceptedContextKeys) || contextProvider.acceptedContextKeys.length === 0) {
    errors.push("ProductIntegration contextProvider.acceptedContextKeys must be a non-empty array");
  }
  if (typeof contextProvider?.maxContextBytes !== "number" || contextProvider.maxContextBytes <= 0) {
    errors.push("ProductIntegration contextProvider.maxContextBytes must be a positive number");
  }

  const confirmationBridge = typeof record?.confirmationBridge === "object" && record.confirmationBridge !== null ? record.confirmationBridge as Record<string, unknown> : undefined;
  if (confirmationBridge === undefined || !["product_owned", "waggle_dev_only", "none"].includes(String(confirmationBridge.type))) {
    errors.push("ProductIntegration confirmationBridge.type must be product_owned, waggle_dev_only, or none");
  }
  if (confirmationBridge?.type !== "product_owned") {
    errors.push("ProductIntegration confirmationBridge.type must be product_owned for production governance baseline");
  }
  if (!Array.isArray(confirmationBridge?.requiredForEffects)) {
    errors.push("ProductIntegration confirmationBridge.requiredForEffects must be an array");
  }

  const dataBoundary = typeof record?.dataBoundary === "object" && record.dataBoundary !== null ? record.dataBoundary as Record<string, unknown> : undefined;
  if (dataBoundary?.waggleMayStoreBusinessObjects !== false) {
    errors.push("ProductIntegration dataBoundary.waggleMayStoreBusinessObjects must be false");
  }
  if (dataBoundary?.businessDatabaseOwner !== "product_backend") {
    errors.push("ProductIntegration dataBoundary.businessDatabaseOwner must be product_backend");
  }
  if (dataBoundary?.finalBusinessWriteOwner !== "product_backend") {
    errors.push("ProductIntegration dataBoundary.finalBusinessWriteOwner must be product_backend");
  }
  if (dataBoundary?.productCredentialVisibility !== "tool_proxy_only") {
    errors.push("ProductIntegration dataBoundary.productCredentialVisibility must be tool_proxy_only");
  }

  return errors;
}

export interface ProductIntegrationToolPolicyDefinition {
  readonly name: string;
  readonly directBusinessWrite: boolean;
}

export function isToolAllowedByProductIntegration(toolName: string, productIntegration: { readonly toolProvider: { readonly allowedToolNamespaces: readonly string[] } }): boolean {
  return productIntegration.toolProvider.allowedToolNamespaces.some((namespace) => toolName.startsWith(namespace.endsWith(".*") ? namespace.slice(0, -1) : namespace));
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
