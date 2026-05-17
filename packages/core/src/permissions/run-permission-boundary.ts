export const runPermissionBoundarySources = [
  "BeeLoop global safety policy",
  "ProductIntegration policy",
  "AgentPackage permissions",
  "ToolRegistry risk/effect metadata",
  "User and workspace permission",
  "Session state",
  "ExecutionEnvironment capability",
  "SandboxProfile",
  "RunRequest context",
  "Confirmation policy"
] as const;

export const runPermissionBoundaryPlan = {
  unit: "RunPermissionBoundary",
  requiredForEveryRun: true,
  compiledBy: "PermissionCompiler",
  capabilityToken: "optional_boundary_carrier",
  productCredentialsVisibleToRunner: false,
  implementationStatus: "contract_skeleton"
} as const;
