import {
  agentPackageManifestJsonSchema,
  capabilityTokenJsonSchema,
  changeProposalJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  releaseRequestJsonSchema,
  runRequestJsonSchema,
  runTraceEventJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema
} from "../schemas/index.js";

export {
  agentPackageManifestJsonSchema,
  capabilityTokenJsonSchema,
  changeProposalJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  releaseRequestJsonSchema,
  runRequestJsonSchema,
  runTraceEventJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema
};

export const beeLoopJsonSchemaRegistry = Object.freeze({
  [agentPackageManifestJsonSchema.$id]: agentPackageManifestJsonSchema,
  [runRequestJsonSchema.$id]: runRequestJsonSchema,
  [toolDefinitionJsonSchema.$id]: toolDefinitionJsonSchema,
  [capabilityTokenJsonSchema.$id]: capabilityTokenJsonSchema,
  [permissionDecisionInputJsonSchema.$id]: permissionDecisionInputJsonSchema,
  [permissionDecisionOutputJsonSchema.$id]: permissionDecisionOutputJsonSchema,
  [memoryRecordJsonSchema.$id]: memoryRecordJsonSchema,
  [runTraceEventJsonSchema.$id]: runTraceEventJsonSchema,
  [changeProposalJsonSchema.$id]: changeProposalJsonSchema,
  [releaseRequestJsonSchema.$id]: releaseRequestJsonSchema
});
