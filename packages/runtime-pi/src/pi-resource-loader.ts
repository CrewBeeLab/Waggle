export interface PiPackageResourceLoaderPlan {
  readonly loader: "signed_package_resource_loader";
  readonly packageBundle: "read_only";
  readonly promptSource: "package_bundle";
  readonly toolManifestSource: "package_bundle";
  readonly mutablePackageFiles: false;
  readonly implementationStatus: "contract_skeleton";
}

export const piPackageResourceLoaderPlan: PiPackageResourceLoaderPlan = {
  loader: "signed_package_resource_loader",
  packageBundle: "read_only",
  promptSource: "package_bundle",
  toolManifestSource: "package_bundle",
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
