export * from "./product-integration-registry-service.js";
export * from "./product-integration-validation.js";
export * from "./provider-http-client.js";
export * from "./provider-resolver-service.js";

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
  agentReceivesProductServiceCredential: false
} as const;
