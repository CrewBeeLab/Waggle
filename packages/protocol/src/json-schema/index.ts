import {
  agentPackageManifestJsonSchema,
  businessEffectProposalJsonSchema,
  changeProposalJsonSchema,
  confirmationResultJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  productIntegrationManifestJsonSchema,
  releaseRequestJsonSchema,
  runRequestJsonSchema,
  agentSessionRecordJsonSchema,
  sandboxProfileJsonSchema,
  runTraceEventJsonSchema,
  runPermissionBoundaryJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema,
  runnerWorkerPoolManifestJsonSchema
} from "../schemas/index.js";

export {
  agentPackageManifestJsonSchema,
  businessEffectProposalJsonSchema,
  changeProposalJsonSchema,
  confirmationResultJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  productIntegrationManifestJsonSchema,
  releaseRequestJsonSchema,
  runRequestJsonSchema,
  agentSessionRecordJsonSchema,
  sandboxProfileJsonSchema,
  runTraceEventJsonSchema,
  runPermissionBoundaryJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema,
  runnerWorkerPoolManifestJsonSchema
};

export const waggleJsonSchemaRegistry = Object.freeze({
  [agentPackageManifestJsonSchema.$id]: agentPackageManifestJsonSchema,
  [runRequestJsonSchema.$id]: runRequestJsonSchema,
  [toolDefinitionJsonSchema.$id]: toolDefinitionJsonSchema,
  [productIntegrationManifestJsonSchema.$id]: productIntegrationManifestJsonSchema,
  [agentSessionRecordJsonSchema.$id]: agentSessionRecordJsonSchema,
  [runnerWorkerPoolManifestJsonSchema.$id]: runnerWorkerPoolManifestJsonSchema,
  [sandboxProfileJsonSchema.$id]: sandboxProfileJsonSchema,
  [runPermissionBoundaryJsonSchema.$id]: runPermissionBoundaryJsonSchema,
  [permissionDecisionInputJsonSchema.$id]: permissionDecisionInputJsonSchema,
  [permissionDecisionOutputJsonSchema.$id]: permissionDecisionOutputJsonSchema,
  [memoryRecordJsonSchema.$id]: memoryRecordJsonSchema,
  [runTraceEventJsonSchema.$id]: runTraceEventJsonSchema,
  [businessEffectProposalJsonSchema.$id]: businessEffectProposalJsonSchema,
  [confirmationResultJsonSchema.$id]: confirmationResultJsonSchema,
  [changeProposalJsonSchema.$id]: changeProposalJsonSchema,
  [releaseRequestJsonSchema.$id]: releaseRequestJsonSchema
});
