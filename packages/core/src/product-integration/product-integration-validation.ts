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

export function validateProviderBundle(bundle: unknown): string[] {
  const record = typeof bundle === "object" && bundle !== null ? bundle as Record<string, unknown> : undefined;
  const errors: string[] = [];

  if (typeof record?.schemaVersion !== "string" || record.schemaVersion.length === 0) {
    errors.push("ProviderBundle schemaVersion must be a non-empty string");
  }
  if (typeof record?.providerId !== "string" || record.providerId.length === 0) {
    errors.push("ProviderBundle providerId must be a non-empty string");
  }
  if (typeof record?.version !== "string" || record.version.length === 0) {
    errors.push("ProviderBundle version must be a non-empty string");
  }
  if (typeof record?.displayName !== "string" || record.displayName.length === 0) {
    errors.push("ProviderBundle displayName must be a non-empty string");
  }

  const transport = typeof record?.transport === "object" && record.transport !== null ? record.transport as Record<string, unknown> : undefined;
  if (transport === undefined) {
    errors.push("ProviderBundle transport must be an object");
  } else {
    if (transport.protocol !== "http") {
      errors.push("ProviderBundle transport.protocol must be http");
    }
    const auth = typeof transport.auth === "object" && transport.auth !== null ? transport.auth as Record<string, unknown> : undefined;
    if (auth === undefined) {
      errors.push("ProviderBundle transport.auth must be an object");
    } else {
    if (!["hmac", "mTLS", "service_token", "none"].includes(String(auth.mode))) {
      errors.push("ProviderBundle transport.auth.mode must be hmac, mTLS, service_token, or none");
    }
    if (!["provider_transport_only", "product_backend_only"].includes(String(auth.credentialScope))) {
      errors.push("ProviderBundle transport.auth.credentialScope must be provider_transport_only or product_backend_only");
    }
    }
  }

  const capabilities = typeof record?.capabilities === "object" && record.capabilities !== null ? record.capabilities as Record<string, unknown> : undefined;
  if (capabilities === undefined) {
    errors.push("ProviderBundle capabilities must be an object");
  } else {
    const capabilityLists = [capabilities.tools, capabilities.contexts, capabilities.callbacks, capabilities.confirmations];
    if (!capabilityLists.some((list) => Array.isArray(list) && list.length > 0)) {
      errors.push("ProviderBundle capabilities must declare at least one provider capability");
    }
    for (const [key, value] of Object.entries(capabilities)) {
      if (["tools", "contexts", "callbacks", "confirmations"].includes(key) && (!Array.isArray(value) || !value.every((entry) => typeof entry === "object" && entry !== null))) {
        errors.push(`ProviderBundle capabilities.${key} must contain capability definition objects`);
      }
    }
  }

  const compatibility = typeof record?.compatibility === "object" && record.compatibility !== null ? record.compatibility as Record<string, unknown> : undefined;
  if (typeof compatibility?.waggleProtocol !== "string" || typeof compatibility.providerSchema !== "string") {
    errors.push("ProviderBundle compatibility.waggleProtocol and compatibility.providerSchema must be strings");
  }

  const riskDefaults = typeof record?.riskDefaults === "object" && record.riskDefaults !== null ? record.riskDefaults as Record<string, unknown> : undefined;
  if (riskDefaults?.write === "allow" || riskDefaults?.destructive === "allow") {
    errors.push("ProviderBundle riskDefaults must not allow write or destructive effects by default");
  }

  return errors;
}

export interface ProductIntegrationToolPolicyDefinition {
  readonly name: string;
  readonly directBusinessWrite: boolean;
  readonly implementationType?: string;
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
    if (toolDefinition.implementationType === "waggle_builtin") {
      continue;
    }
    if (!isToolAllowedByProductIntegration(toolDefinition.name, productIntegration)) {
      errors.push(`tool is outside ProductIntegration allowed namespaces: ${toolDefinition.name}`);
    }
    if (toolDefinition.directBusinessWrite && !productIntegration.confirmationBridge.requiredForEffects.includes("directBusinessWrite")) {
      errors.push(`direct business write tool must be product-confirmed by ProductIntegration: ${toolDefinition.name}`);
    }
  }

  return errors;
}
