import type { ProductBoundaryManifest, ToolDefinition } from "@crewbeelab/beeloop-sdk";
import { isJsonRecord, readStringArray } from "../json/json-contract.js";

export function validateProductBoundaryManifest(manifest: unknown): string[] {
  const errors: string[] = [];
  const record = isJsonRecord(manifest) ? manifest : undefined;

  if (typeof record?.productId !== "string" || record.productId.length === 0) {
    errors.push("productBoundary.productId must be a non-empty string");
  }
  if (typeof record?.displayName !== "string" || record.displayName.length === 0) {
    errors.push("productBoundary.displayName must be a non-empty string");
  }
  if (typeof record?.version !== "string" || record.version.length === 0) {
    errors.push("productBoundary.version must be a non-empty string");
  }

  const callback = isJsonRecord(record?.callback) ? record.callback : undefined;
  if (typeof callback?.url !== "string" || callback.url.length === 0) {
    errors.push("productBoundary.callback.url must be a non-empty string");
  }
  if (!["hmac", "mTLS", "none"].includes(String(callback?.auth))) {
    errors.push("productBoundary.callback.auth must be hmac, mTLS, or none");
  }
  const retryPolicy = isJsonRecord(callback?.retryPolicy) ? callback.retryPolicy : undefined;
  if (typeof retryPolicy?.maxAttempts !== "number" || retryPolicy.maxAttempts < 0) {
    errors.push("productBoundary.callback.retryPolicy.maxAttempts must be a non-negative number");
  }
  if (typeof retryPolicy?.backoffMs !== "number" || retryPolicy.backoffMs < 0) {
    errors.push("productBoundary.callback.retryPolicy.backoffMs must be a non-negative number");
  }

  const toolProvider = isJsonRecord(record?.toolProvider) ? record.toolProvider : undefined;
  if (typeof toolProvider?.baseUrl !== "string" || toolProvider.baseUrl.length === 0) {
    errors.push("productBoundary.toolProvider.baseUrl must be a non-empty string");
  }
  if (!["hmac", "mTLS", "service_token"].includes(String(toolProvider?.auth))) {
    errors.push("productBoundary.toolProvider.auth must be hmac, mTLS, or service_token");
  }
  const allowedToolNamespaces = readStringArray(toolProvider?.allowedToolNamespaces);
  if (!allowedToolNamespaces || allowedToolNamespaces.length === 0) {
    errors.push("productBoundary.toolProvider.allowedToolNamespaces must be a non-empty string array");
  }

  const businessEffects = isJsonRecord(record?.businessEffects) ? record.businessEffects : undefined;
  if (businessEffects?.owner !== "product_backend") {
    errors.push("productBoundary.businessEffects.owner must be product_backend");
  }
  if (businessEffects?.directWriteByAgentAllowed !== false) {
    errors.push("productBoundary.businessEffects.directWriteByAgentAllowed must be false");
  }
  if (!readStringArray(businessEffects?.confirmationBridgeRequiredFor)) {
    errors.push("productBoundary.businessEffects.confirmationBridgeRequiredFor must be a string array");
  }

  const dataBoundary = isJsonRecord(record?.dataBoundary) ? record.dataBoundary : undefined;
  if (dataBoundary?.beeLoopMayStoreBusinessObjects !== false) {
    errors.push("productBoundary.dataBoundary.beeLoopMayStoreBusinessObjects must be false");
  }
  if (typeof dataBoundary?.beeLoopMayStoreSummaries !== "boolean") {
    errors.push("productBoundary.dataBoundary.beeLoopMayStoreSummaries must be boolean");
  }
  if (!["none", "redacted", "summary"].includes(String(dataBoundary?.beeLoopMayStoreTracePayloads))) {
    errors.push("productBoundary.dataBoundary.beeLoopMayStoreTracePayloads must be none, redacted, or summary");
  }

  return errors;
}

export function isToolAllowedByProductBoundary(toolName: string, productBoundary: ProductBoundaryManifest): boolean {
  if (toolName.startsWith("beeloop.")) {
    return true;
  }

  return productBoundary.toolProvider.allowedToolNamespaces.some((namespace) => toolName.startsWith(namespace));
}

export function validateToolRegistryAgainstProductBoundary(toolDefinitions: readonly ToolDefinition[], productBoundary: ProductBoundaryManifest): string[] {
  const errors: string[] = [];

  for (const toolDefinition of toolDefinitions) {
    if (!isToolAllowedByProductBoundary(toolDefinition.name, productBoundary)) {
      errors.push(`tool is outside Product Boundary allowed namespaces: ${toolDefinition.name}`);
    }
    if (toolDefinition.directBusinessWrite && productBoundary.businessEffects.directWriteByAgentAllowed === false) {
      errors.push(`direct business write tool is forbidden by Product Boundary: ${toolDefinition.name}`);
    }
  }

  return errors;
}

export const productBoundaryContract = {
  businessDataOwner: "product_backend",
  businessWritesOwner: "product_backend",
  beeLoopOwnsBusinessObjects: false,
  agentCanModifyProductBoundary: false,
  implementationStatus: "contract_skeleton"
} as const;
