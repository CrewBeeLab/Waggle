export interface PiPackageResourceLoaderPlan {
  readonly loader: "locked_beeloop_resource_loader";
  readonly packageBundle: "read_only";
  readonly promptSource: "package_bundle";
  readonly toolManifestSource: "package_bundle";
  readonly discoversProjectResources: false;
  readonly discoversGlobalResources: false;
  readonly readsAgentsMdFromCwd: false;
  readonly mutablePackageFiles: false;
  readonly implementationStatus: "contract_skeleton";
}

export const piPackageResourceLoaderPlan: PiPackageResourceLoaderPlan = {
  loader: "locked_beeloop_resource_loader",
  packageBundle: "read_only",
  promptSource: "package_bundle",
  toolManifestSource: "package_bundle",
  discoversProjectResources: false,
  discoversGlobalResources: false,
  readsAgentsMdFromCwd: false,
  mutablePackageFiles: false,
  implementationStatus: "contract_skeleton"
};

export const piResourceLoaderInputs = [
  "Agent Package manifest hash",
  "prompt hash",
  "tool schema hash",
  "permission policy hash",
  "memory scope hash",
  "card schema hash"
] as const;

export const piResourceDiscoveryDenied = [
  "~/.pi/agent/extensions",
  "~/.pi/agent/skills",
  "~/.pi/agent/prompts",
  "~/.pi/agent/settings.json",
  ".pi/extensions",
  ".pi/skills",
  ".pi/prompts",
  ".pi/settings.json",
  "AGENTS.md from arbitrary cwd"
] as const;
