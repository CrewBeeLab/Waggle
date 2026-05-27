export function createBuildManifest({ workspaceManifest, securityPolicy, toolRegistry, packageRegistry, productIntegration, workerPools, sandboxProfiles, samplePackage }, { modules, generatedAt = new Date().toISOString() }) {
  return {
    kind: "WaggleBuildManifest",
    generatedAt,
    positioning: "Waggle is a product-native Governed Agent Runtime / Agent Control Plane that runs product-specific AgentPackages within explicit RunPermissionBoundaries.",
    positioningBaseline: "Waggle 产品定位书 v0.7",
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
      id: samplePackage.packageId,
      version: samplePackage.version,
      productIntegrationId: samplePackage.productIntegrationId,
      packageKind: samplePackage.packageKind,
      allowedTools: samplePackage.toolManifest.allowedTools
    },
    productIntegration: {
      productId: productIntegration.productId,
      allowedToolNamespaces: productIntegration.toolProvider.allowedToolNamespaces,
      confirmationRequiredForEffects: productIntegration.confirmationBridge.requiredForEffects,
      directBusinessWriteByAgentAllowed: false,
      beeLoopMayStoreBusinessObjects: productIntegration.dataBoundary.beeLoopMayStoreBusinessObjects
    },
    packageRegistry: {
      kind: packageRegistry.kind,
      packages: packageRegistry.packages.map((registeredPackage) => registeredPackage.id)
    },
    tools: {
      productId: toolRegistry.productId,
      count: toolRegistry.tools.length,
      names: toolRegistry.tools.map((tool) => tool.name)
    },
    workers: {
      poolIds: workerPools.pools.map((pool) => pool.poolId),
      defaultLifecycle: securityPolicy.runnerWorker.defaultLifecycle
    },
    sandboxProfiles: {
      profileIds: sandboxProfiles.profiles.map((profile) => profile.id)
    },
    policy: {
      defaultDecision: securityPolicy.defaultDecision,
      protectedToolPatterns: securityPolicy.protectedToolPatterns,
      runPermissionBoundaryTtlSeconds: securityPolicy.runPermissionBoundary.ttlSeconds,
      runPermissionBoundaryRequired: securityPolicy.runPermissionBoundary.required === true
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
  const { workspaceManifest, securityPolicy, toolRegistry, packageRegistry, productIntegration, workerPools, sandboxProfiles, samplePackage } = sources;
  const errors = [];

  assertCondition(buildManifest.kind === "WaggleBuildManifest", "manifest.kind must be WaggleBuildManifest", errors);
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

  assertCondition(buildManifest.package?.id === samplePackage.packageId, "manifest.package.id must match sample package packageId", errors);
  assertCondition(buildManifest.package?.version === samplePackage.version, "manifest.package.version must match sample package version", errors);
  assertCondition(
    sameJson(buildManifest.package?.allowedTools, samplePackage.toolManifest.allowedTools),
    "manifest.package.allowedTools must match sample package allowed tools",
    errors
  );

  assertCondition(buildManifest.productIntegration?.productId === productIntegration.productId, "manifest.productIntegration.productId must match Product Integration", errors);
  assertCondition(buildManifest.productIntegration?.directBusinessWriteByAgentAllowed === false, "manifest.productIntegration must deny direct business writes by Agent", errors);

  assertCondition(buildManifest.packageRegistry?.kind === packageRegistry.kind, "manifest.packageRegistry.kind must match package registry", errors);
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

  assertCondition(
    sameJson(buildManifest.workers?.poolIds, workerPools.pools.map((pool) => pool.poolId)),
    "manifest.workers.poolIds must match worker pool ids",
    errors
  );
  assertCondition(
    sameJson(buildManifest.sandboxProfiles?.profileIds, sandboxProfiles.profiles.map((profile) => profile.id)),
    "manifest.sandboxProfiles.profileIds must match sandbox profile ids",
    errors
  );

  assertCondition(buildManifest.policy?.defaultDecision === securityPolicy.defaultDecision, "manifest.policy.defaultDecision must match security policy", errors);
  assertCondition(
    buildManifest.policy?.runPermissionBoundaryTtlSeconds === securityPolicy.runPermissionBoundary.ttlSeconds,
    "manifest.policy.runPermissionBoundaryTtlSeconds must match security policy",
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
