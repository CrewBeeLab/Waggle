export { createSdkSchemaDescriptor, type SdkSchemaDescriptor, type SdkSchemaRuntime } from "./schema-descriptor.js";
export { agentPackageManifestJsonSchema, agentPackageManifestSchemaDescriptor } from "./agent-package-schema.js";
export { capabilityTokenJsonSchema, capabilityTokenSchemaDescriptor } from "./capability-token-schema.js";
export { memoryRecordJsonSchema, memoryRecordSchemaDescriptor } from "./memory-schema.js";
export { permissionDecisionInputJsonSchema, permissionDecisionInputSchemaDescriptor, permissionDecisionOutputJsonSchema, permissionDecisionOutputSchemaDescriptor } from "./permission-schema.js";
export { changeProposalJsonSchema, changeProposalSchemaDescriptor } from "./proposal-schema.js";
export { releaseRequestJsonSchema, releaseRequestSchemaDescriptor } from "./release-schema.js";
export { productBoundaryManifestJsonSchema, productBoundaryManifestSchemaDescriptor } from "./product-boundary-schema.js";
export { productIntegrationManifestJsonSchema, productIntegrationManifestSchemaDescriptor } from "./product-integration-schema.js";
export { runPermissionSnapshotJsonSchema, runPermissionSnapshotSchemaDescriptor } from "./run-permission-schema.js";
export { runRequestJsonSchema, runRequestSchemaDescriptor } from "./run-schema.js";
export { agentSessionRecordJsonSchema, agentSessionRecordSchemaDescriptor } from "./session-schema.js";
export { sandboxProfileJsonSchema, sandboxProfileSchemaDescriptor } from "./sandbox-profile-schema.js";
export { runTraceEventJsonSchema, runTraceEventSchemaDescriptor } from "./trace-schema.js";
export { toolDefinitionJsonSchema, toolDefinitionSchemaDescriptor } from "./tool-schema.js";
export { runnerWorkerPoolManifestJsonSchema, runnerWorkerPoolManifestSchemaDescriptor } from "./worker-pool-schema.js";
export { capabilityTokenZodSchema, productBoundaryManifestZodSchema, productIntegrationManifestZodSchema, releaseRequestZodSchema, runRequestZodSchema, zodRuntimeSchemaPlan } from "./zod-schema.js";

import { agentPackageManifestJsonSchema, agentPackageManifestSchemaDescriptor } from "./agent-package-schema.js";
import { capabilityTokenJsonSchema, capabilityTokenSchemaDescriptor } from "./capability-token-schema.js";
import { memoryRecordJsonSchema, memoryRecordSchemaDescriptor } from "./memory-schema.js";
import { permissionDecisionInputJsonSchema, permissionDecisionInputSchemaDescriptor, permissionDecisionOutputJsonSchema, permissionDecisionOutputSchemaDescriptor } from "./permission-schema.js";
import { changeProposalJsonSchema, changeProposalSchemaDescriptor } from "./proposal-schema.js";
import { releaseRequestJsonSchema, releaseRequestSchemaDescriptor } from "./release-schema.js";
import { productBoundaryManifestJsonSchema, productBoundaryManifestSchemaDescriptor } from "./product-boundary-schema.js";
import { productIntegrationManifestJsonSchema, productIntegrationManifestSchemaDescriptor } from "./product-integration-schema.js";
import { runPermissionSnapshotJsonSchema, runPermissionSnapshotSchemaDescriptor } from "./run-permission-schema.js";
import { runRequestJsonSchema, runRequestSchemaDescriptor } from "./run-schema.js";
import { agentSessionRecordJsonSchema, agentSessionRecordSchemaDescriptor } from "./session-schema.js";
import { sandboxProfileJsonSchema, sandboxProfileSchemaDescriptor } from "./sandbox-profile-schema.js";
import { runTraceEventJsonSchema, runTraceEventSchemaDescriptor } from "./trace-schema.js";
import { toolDefinitionJsonSchema, toolDefinitionSchemaDescriptor } from "./tool-schema.js";
import { runnerWorkerPoolManifestJsonSchema, runnerWorkerPoolManifestSchemaDescriptor } from "./worker-pool-schema.js";

export const sdkSchemaDescriptors = [
  agentPackageManifestSchemaDescriptor,
  runRequestSchemaDescriptor,
  toolDefinitionSchemaDescriptor,
  productBoundaryManifestSchemaDescriptor,
  productIntegrationManifestSchemaDescriptor,
  agentSessionRecordSchemaDescriptor,
  runPermissionSnapshotSchemaDescriptor,
  runnerWorkerPoolManifestSchemaDescriptor,
  sandboxProfileSchemaDescriptor,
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
  productIntegrationManifestJsonSchema,
  agentSessionRecordJsonSchema,
  runPermissionSnapshotJsonSchema,
  runnerWorkerPoolManifestJsonSchema,
  sandboxProfileJsonSchema,
  capabilityTokenJsonSchema,
  permissionDecisionInputJsonSchema,
  permissionDecisionOutputJsonSchema,
  memoryRecordJsonSchema,
  runTraceEventJsonSchema,
  changeProposalJsonSchema,
  releaseRequestJsonSchema
] as const;
