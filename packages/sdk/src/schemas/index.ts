export { createSdkSchemaDescriptor, type SdkSchemaDescriptor, type SdkSchemaRuntime } from "./schema-descriptor.js";
export { agentPackageManifestJsonSchema, agentPackageManifestSchemaDescriptor } from "./agent-package-schema.js";
export { memoryRecordJsonSchema, memoryRecordSchemaDescriptor } from "./memory-schema.js";
export { permissionDecisionInputJsonSchema, permissionDecisionInputSchemaDescriptor, permissionDecisionOutputJsonSchema, permissionDecisionOutputSchemaDescriptor } from "./permission-schema.js";
export { changeProposalJsonSchema, changeProposalSchemaDescriptor } from "./proposal-schema.js";
export { runRequestJsonSchema, runRequestSchemaDescriptor } from "./run-schema.js";
export { runTraceEventJsonSchema, runTraceEventSchemaDescriptor } from "./trace-schema.js";
export { toolDefinitionJsonSchema, toolDefinitionSchemaDescriptor } from "./tool-schema.js";

import { agentPackageManifestJsonSchema, agentPackageManifestSchemaDescriptor } from "./agent-package-schema.js";
import { memoryRecordJsonSchema, memoryRecordSchemaDescriptor } from "./memory-schema.js";
import { permissionDecisionInputJsonSchema, permissionDecisionInputSchemaDescriptor, permissionDecisionOutputJsonSchema, permissionDecisionOutputSchemaDescriptor } from "./permission-schema.js";
import { changeProposalJsonSchema, changeProposalSchemaDescriptor } from "./proposal-schema.js";
import { runRequestJsonSchema, runRequestSchemaDescriptor } from "./run-schema.js";
import { runTraceEventJsonSchema, runTraceEventSchemaDescriptor } from "./trace-schema.js";
import { toolDefinitionJsonSchema, toolDefinitionSchemaDescriptor } from "./tool-schema.js";

export const sdkSchemaDescriptors = [
  agentPackageManifestSchemaDescriptor,
  runRequestSchemaDescriptor,
  toolDefinitionSchemaDescriptor,
  permissionDecisionInputSchemaDescriptor,
  permissionDecisionOutputSchemaDescriptor,
  memoryRecordSchemaDescriptor,
  runTraceEventSchemaDescriptor,
  changeProposalSchemaDescriptor
] as const;

export const sdkJsonSchemaContracts = [
  agentPackageManifestJsonSchema,
  runRequestJsonSchema,
  toolDefinitionJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  memoryRecordJsonSchema,
  runTraceEventJsonSchema,
  changeProposalJsonSchema
] as const;
