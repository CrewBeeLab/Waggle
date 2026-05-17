import {
  agentPackageManifestJsonSchema,
  capabilityTokenJsonSchema,
  changeProposalJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  productIntegrationManifestJsonSchema,
  productBoundaryManifestJsonSchema,
  runPermissionSnapshotJsonSchema,
  releaseRequestJsonSchema,
  runRequestJsonSchema,
  agentSessionRecordJsonSchema,
  sandboxProfileJsonSchema,
  runTraceEventJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema,
  runnerWorkerPoolManifestJsonSchema
} from "../schemas/index.js";

export {
  agentPackageManifestJsonSchema,
  capabilityTokenJsonSchema,
  changeProposalJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  productIntegrationManifestJsonSchema,
  productBoundaryManifestJsonSchema,
  runPermissionSnapshotJsonSchema,
  releaseRequestJsonSchema,
  runRequestJsonSchema,
  agentSessionRecordJsonSchema,
  sandboxProfileJsonSchema,
  runTraceEventJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema,
  runnerWorkerPoolManifestJsonSchema
};

export const beeLoopJsonSchemaRegistry = Object.freeze({
  [agentPackageManifestJsonSchema.$id]: agentPackageManifestJsonSchema,
  [runRequestJsonSchema.$id]: runRequestJsonSchema,
  [toolDefinitionJsonSchema.$id]: toolDefinitionJsonSchema,
  [productBoundaryManifestJsonSchema.$id]: productBoundaryManifestJsonSchema,
  [productIntegrationManifestJsonSchema.$id]: productIntegrationManifestJsonSchema,
  [agentSessionRecordJsonSchema.$id]: agentSessionRecordJsonSchema,
  [runPermissionSnapshotJsonSchema.$id]: runPermissionSnapshotJsonSchema,
  [runnerWorkerPoolManifestJsonSchema.$id]: runnerWorkerPoolManifestJsonSchema,
  [sandboxProfileJsonSchema.$id]: sandboxProfileJsonSchema,
  [capabilityTokenJsonSchema.$id]: capabilityTokenJsonSchema,
  [permissionDecisionInputJsonSchema.$id]: permissionDecisionInputJsonSchema,
  [permissionDecisionOutputJsonSchema.$id]: permissionDecisionOutputJsonSchema,
  [memoryRecordJsonSchema.$id]: memoryRecordJsonSchema,
  [runTraceEventJsonSchema.$id]: runTraceEventJsonSchema,
  [changeProposalJsonSchema.$id]: changeProposalJsonSchema,
  [releaseRequestJsonSchema.$id]: releaseRequestJsonSchema
});
