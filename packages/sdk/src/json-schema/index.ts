import {
  agentPackageManifestJsonSchema,
  changeProposalJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  runRequestJsonSchema,
  runTraceEventJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema
} from "../schemas/index.js";

export {
  agentPackageManifestJsonSchema,
  changeProposalJsonSchema,
  memoryRecordJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  runRequestJsonSchema,
  runTraceEventJsonSchema,
  sdkJsonSchemaContracts,
  toolDefinitionJsonSchema
};

export const beeLoopJsonSchemaRegistry = Object.freeze({
  [agentPackageManifestJsonSchema.$id]: agentPackageManifestJsonSchema,
  [runRequestJsonSchema.$id]: runRequestJsonSchema,
  [toolDefinitionJsonSchema.$id]: toolDefinitionJsonSchema,
  [permissionDecisionInputJsonSchema.$id]: permissionDecisionInputJsonSchema,
  [permissionDecisionOutputJsonSchema.$id]: permissionDecisionOutputJsonSchema,
  [memoryRecordJsonSchema.$id]: memoryRecordJsonSchema,
  [runTraceEventJsonSchema.$id]: runTraceEventJsonSchema,
  [changeProposalJsonSchema.$id]: changeProposalJsonSchema
});
