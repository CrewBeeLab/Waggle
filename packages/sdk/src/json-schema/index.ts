import {
  agentPackageManifestJsonSchema,
  changeProposalJsonSchema,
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
  changeProposalJsonSchema,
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

export const beeLoopJsonSchemaRegistry = Object.freeze({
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
  [changeProposalJsonSchema.$id]: changeProposalJsonSchema,
  [releaseRequestJsonSchema.$id]: releaseRequestJsonSchema
});
