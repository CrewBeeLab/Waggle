export { createSdkSchemaDescriptor, type SdkSchemaDescriptor, type SdkSchemaRuntime } from "./schema-descriptor.js";
export { agentPackageManifestJsonSchema, agentPackageManifestSchemaDescriptor } from "./agent-package-schema.js";
export { capabilityTokenJsonSchema, capabilityTokenSchemaDescriptor } from "./capability-token-schema.js";
export { memoryRecordJsonSchema, memoryRecordSchemaDescriptor } from "./memory-schema.js";
export { permissionDecisionInputJsonSchema, permissionDecisionInputSchemaDescriptor, permissionDecisionOutputJsonSchema, permissionDecisionOutputSchemaDescriptor } from "./permission-schema.js";
export { changeProposalJsonSchema, changeProposalSchemaDescriptor } from "./proposal-schema.js";
export { releaseRequestJsonSchema, releaseRequestSchemaDescriptor } from "./release-schema.js";
export { productBoundaryManifestJsonSchema, productBoundaryManifestSchemaDescriptor } from "./product-boundary-schema.js";
export { runRequestJsonSchema, runRequestSchemaDescriptor } from "./run-schema.js";
export { runTraceEventJsonSchema, runTraceEventSchemaDescriptor } from "./trace-schema.js";
export { toolDefinitionJsonSchema, toolDefinitionSchemaDescriptor } from "./tool-schema.js";
export { capabilityTokenZodSchema, productBoundaryManifestZodSchema, releaseRequestZodSchema, runRequestZodSchema, zodRuntimeSchemaPlan } from "./zod-schema.js";

import { agentPackageManifestJsonSchema, agentPackageManifestSchemaDescriptor } from "./agent-package-schema.js";
import { capabilityTokenJsonSchema, capabilityTokenSchemaDescriptor } from "./capability-token-schema.js";
import { memoryRecordJsonSchema, memoryRecordSchemaDescriptor } from "./memory-schema.js";
import { permissionDecisionInputJsonSchema, permissionDecisionInputSchemaDescriptor, permissionDecisionOutputJsonSchema, permissionDecisionOutputSchemaDescriptor } from "./permission-schema.js";
import { changeProposalJsonSchema, changeProposalSchemaDescriptor } from "./proposal-schema.js";
import { releaseRequestJsonSchema, releaseRequestSchemaDescriptor } from "./release-schema.js";
import { productBoundaryManifestJsonSchema, productBoundaryManifestSchemaDescriptor } from "./product-boundary-schema.js";
import { runRequestJsonSchema, runRequestSchemaDescriptor } from "./run-schema.js";
import { runTraceEventJsonSchema, runTraceEventSchemaDescriptor } from "./trace-schema.js";
import { toolDefinitionJsonSchema, toolDefinitionSchemaDescriptor } from "./tool-schema.js";

export const sdkSchemaDescriptors = [
  agentPackageManifestSchemaDescriptor,
  runRequestSchemaDescriptor,
  toolDefinitionSchemaDescriptor,
  productBoundaryManifestSchemaDescriptor,
  capabilityTokenSchemaDescriptor,
  permissionDecisionInputSchemaDescriptor,
  permissionDecisionOutputSchemaDescriptor,
  memoryRecordSchemaDescriptor,
  runTraceEventSchemaDescriptor,
  changeProposalSchemaDescriptor,
  releaseRequestSchemaDescriptor
] as const;

export const sdkJsonSchemaContracts = [
  agentPackageManifestJsonSchema,
  runRequestJsonSchema,
  toolDefinitionJsonSchema,
  productBoundaryManifestJsonSchema,
  capabilityTokenJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  memoryRecordJsonSchema,
  runTraceEventJsonSchema,
  changeProposalJsonSchema,
  releaseRequestJsonSchema
] as const;
