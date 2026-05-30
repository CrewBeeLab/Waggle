export * from "./agent-package-author-source.js";
export * from "./agent-package-registry-service.js";
export * from "./package-registry.js";
export * from "./tool-registry.js";
export * from "./tool-registry-service.js";

export const packageRegistryResponsibilities = [
  "register Agent Package",
  "validate manifest, tool schema, card schema, policy, memory scope",
  "generate manifest/prompt/tool/policy/card/memory hashes",
  "manage versions and release status",
  "bind evals and release approvals",
  "export read-only package bundles to runtime"
] as const;

export const packageVersionStatuses = ["draft", "reviewing", "approved", "released", "deprecated", "rolled_back"] as const;
