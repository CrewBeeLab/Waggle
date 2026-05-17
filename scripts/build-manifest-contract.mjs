export function createBuildManifest({ packageJson, workspaceManifest, securityPolicy, toolRegistry, packageRegistry, productBoundary, samplePackage }, { modules, generatedAt = new Date().toISOString() }) {
  return {
    kind: "BeeLoopBuildManifest",
    version: packageJson.version,
    generatedAt,
    positioning: "Sandboxed, permissioned, auditable Agent Harness for CrewBeeLab products.",
    stack: {
      language: workspaceManifest.language,
      nodeRuntime: workspaceManifest.nodeRuntime,
      apiFramework: workspaceManifest.apiFramework,
      schemaStack: workspaceManifest.schemaStack,
      runtimeAdapters: workspaceManifest.runtimeAdapters,
      deployment: workspaceManifest.deployment,
      observability: workspaceManifest.observability
    },
    workspace: {
      apps: workspaceManifest.apps.map((app) => app.name),
      packages: workspaceManifest.packages.map((workspacePackage) => workspacePackage.name)
    },
    modules,
    package: {
      id: samplePackage.id,
      version: samplePackage.version,
      modes: samplePackage.modes.map((mode) => mode.id)
    },
    productBoundary: {
      productId: productBoundary.productId,
      version: productBoundary.version,
      allowedToolNamespaces: productBoundary.toolProvider.allowedToolNamespaces,
      directWriteByAgentAllowed: productBoundary.businessEffects.directWriteByAgentAllowed
    },
    packageRegistry: {
      kind: packageRegistry.kind,
      version: packageRegistry.version,
      packages: packageRegistry.packages.map((registeredPackage) => registeredPackage.id)
    },
    tools: {
      productId: toolRegistry.productId,
      count: toolRegistry.tools.length,
      names: toolRegistry.tools.map((tool) => tool.name)
    },
    policy: {
      defaultDecision: securityPolicy.defaultDecision,
      protectedToolPatterns: securityPolicy.protectedToolPatterns,
      capabilityTokenTtlSeconds: securityPolicy.capabilityToken.ttlSeconds
    }
  };
}

export function attachBuildManifestHashes(buildManifest, hashes) {
  return {
    ...buildManifest,
    hashes
  };
}

export function validateBuildContractSources({ toolRegistry, samplePackage }, { validateToolRegistry, validateAgentPackageManifest }) {
  return [
    ...validateToolRegistry(toolRegistry.tools),
    ...validateAgentPackageManifest(samplePackage, toolRegistry.tools)
  ];
}

function assertCondition(condition, message, errors) {
  if (!condition) {
    errors.push(message);
  }
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function verifyBuildManifest(buildManifest, sources, expectedHashes) {
  const { packageJson, workspaceManifest, securityPolicy, toolRegistry, packageRegistry, productBoundary, samplePackage } = sources;
  const errors = [];

  assertCondition(buildManifest.kind === "BeeLoopBuildManifest", "manifest.kind must be BeeLoopBuildManifest", errors);
  assertCondition(buildManifest.version === packageJson.version, "manifest.version must match package.json version", errors);
  assertCondition(buildManifest.stack?.language === workspaceManifest.language, "manifest.stack.language must match workspace manifest", errors);
  assertCondition(buildManifest.stack?.nodeRuntime === workspaceManifest.nodeRuntime, "manifest.stack.nodeRuntime must match workspace manifest", errors);
  assertCondition(buildManifest.stack?.apiFramework === workspaceManifest.apiFramework, "manifest.stack.apiFramework must match workspace manifest", errors);

  assertCondition(
    sameJson(buildManifest.workspace?.apps, workspaceManifest.apps.map((app) => app.name)),
    "manifest.workspace.apps must match workspace manifest app names",
    errors
  );
  assertCondition(
    sameJson(buildManifest.workspace?.packages, workspaceManifest.packages.map((workspacePackage) => workspacePackage.name)),
    "manifest.workspace.packages must match workspace manifest package names",
    errors
  );

  assertCondition(buildManifest.package?.id === samplePackage.id, "manifest.package.id must match sample package id", errors);
  assertCondition(buildManifest.package?.version === samplePackage.version, "manifest.package.version must match sample package version", errors);
  assertCondition(
    sameJson(buildManifest.package?.modes, samplePackage.modes.map((mode) => mode.id)),
    "manifest.package.modes must match sample package modes",
    errors
  );

  assertCondition(buildManifest.productBoundary?.productId === productBoundary.productId, "manifest.productBoundary.productId must match Product Boundary", errors);
  assertCondition(buildManifest.productBoundary?.directWriteByAgentAllowed === false, "manifest.productBoundary.directWriteByAgentAllowed must remain false", errors);

  assertCondition(buildManifest.packageRegistry?.kind === packageRegistry.kind, "manifest.packageRegistry.kind must match package registry", errors);
  assertCondition(buildManifest.packageRegistry?.version === packageRegistry.version, "manifest.packageRegistry.version must match package registry", errors);
  assertCondition(
    sameJson(buildManifest.packageRegistry?.packages, packageRegistry.packages.map((registeredPackage) => registeredPackage.id)),
    "manifest.packageRegistry.packages must match package registry package ids",
    errors
  );

  assertCondition(buildManifest.tools?.productId === toolRegistry.productId, "manifest.tools.productId must match tool registry productId", errors);
  assertCondition(buildManifest.tools?.count === toolRegistry.tools.length, "manifest.tools.count must match tool registry size", errors);
  assertCondition(
    sameJson(buildManifest.tools?.names, toolRegistry.tools.map((tool) => tool.name)),
    "manifest.tools.names must match tool registry names",
    errors
  );

  assertCondition(buildManifest.policy?.defaultDecision === securityPolicy.defaultDecision, "manifest.policy.defaultDecision must match security policy", errors);
  assertCondition(
    buildManifest.policy?.capabilityTokenTtlSeconds === securityPolicy.capabilityToken.ttlSeconds,
    "manifest.policy.capabilityTokenTtlSeconds must match security policy",
    errors
  );
  assertCondition(
    sameJson(buildManifest.policy?.protectedToolPatterns, securityPolicy.protectedToolPatterns),
    "manifest.policy.protectedToolPatterns must match security policy",
    errors
  );

  for (const [hashName, expectedHash] of Object.entries(expectedHashes)) {
    assertCondition(buildManifest.hashes?.[hashName] === expectedHash, `manifest.hashes.${hashName} must match source file hash`, errors);
  }

  return errors;
}
