export const waggleProductPositioning = {
  version: "v0.7-product-positioning-baseline",
  positioning: "Waggle is a governed Agent Harness that runs product-specific AgentPackages within explicit RunPermissionBoundaries.",
  shortPositioning: "Waggle lets agents act within explicit RunPermissionBoundaries.",
  category: ["Governed Agent Runtime", "Agent Control Plane", "Product-native Agent Harness"],
  valueProposition: "Agent power, product control.",
  controlPlaneOwns: [
    "AgentPackage loading",
    "AgentSession and AgentRun governance",
    "RunPermissionBoundary compilation and explain",
    "Tool Proxy enforcement",
    "Permission Guard decisions",
    "SandboxProfile policy",
    "Trace and Audit",
    "Eval and Release governance",
    "runtime adapter hosting"
  ],
  productBackendOwns: ["business data", "business object lifecycle", "final business writes", "user confirmation", "business rules", "end-user experience"],
  runtimeOwns: ["agent loop", "model call mechanics", "tool call mechanics", "streaming event surface", "execution mechanics"],
  nonGoals: ["chat backend", "model gateway", "workflow DAG engine", "MCP server", "PI wrapper", "product backend", "coding-agent runtime", "unlimited automation platform"],
  productFacingObjects: ["Project", "AgentPackage", "AgentRun", "result", "event", "artifact", "confirmation"],
  internalExecutionObjects: ["Workspace", "RunWorkspaceView", "RunnerWorker", "ExecutionEnvironment", "SandboxProfile"],
  publicApiBoundary: [
    "Product-facing run creation is Project-first",
    "Waggle-generated projectId is the public Project identifier",
    "Workspace identifiers are internal execution identifiers",
    "ordinary Product APIs must not expose workspaceId, defaultWorkspaceId, or workspaceViewId"
  ],
  principles: [
    "governance-first, not automation-first",
    "deny by default",
    "ProductIntegration is separate from AgentPackage",
    "Tool Proxy is the only tool-call exit",
    "Product Backend owns final business writes",
    "runtime is replaceable; Waggle governance semantics are not",
    "ordinary users should see product results, not Harness internals"
  ],
  mvpNonNegotiables: [
    "agents cannot directly access product databases",
    "agents cannot directly access product service credentials",
    "agents cannot bypass Tool Proxy",
    "agents cannot bypass required confirmation",
    "agents cannot modify their own AgentPackage or permissions",
    "agents do not get shell, arbitrary file access, or arbitrary network access by default",
    "high-impact behavior must be traceable, explainable, and auditable"
  ],
  requiredMvpProofs: [
    "load one AgentPackage",
    "create AgentSession and AgentRun",
    "compile RunPermissionBoundary for every AgentRun",
    "route every tool call through Tool Proxy, permission validation, and audit",
    "return results, events, proposals, or business effects safely to the product"
  ]
} as const;

export const waggleForbiddenBoundaryConcepts = [
  ["Capability", "Token"].join(""),
  ["Run", "Permission", "Snapshot"].join(""),
  ["Boundary", "Claims"].join(""),
  ["Permission", "Token"].join(""),
  ["Execution", "Token"].join(""),
  ["Access", "Token"].join(""),
  ["Run", "Token"].join("")
] as const;

export const waggleForbiddenAgentPackagePatterns = ["mode", "entrypointId", "publicEntryId", "memberId", "allowedAgents", "allowedModes", "agentId + mode routing"] as const;

export const waggleForbiddenToolPatterns = ["product.api.call", "execute_anything", "manage_everything", "raw_sql", "http.fetch_any", "arbitrary_url_fetch"] as const;

export const waggleProductBoundaryInvariants = [
  "Product Backend owns business data and final business writes",
  "Waggle owns runtime governance but does not own product business objects",
  "RunnerWorker, model, and runtime adapter must not hold product service credentials",
  "BusinessEffectProposal is confirmed by the product before final business write",
  "RunPermissionBoundary is not a user credential, product service credential, model key, or Tool Proxy bypass ticket"
] as const;
