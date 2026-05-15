export function createBuildManifest({ packageJson, workspaceManifest, securityPolicy, toolRegistry, packageRegistry, planbeePackage }, { modules, generatedAt = new Date().toISOString() }) {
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
      id: planbeePackage.id,
      version: planbeePackage.version,
      modes: planbeePackage.modes.map((mode) => mode.id)
    },
    packageRegistry: {
      kind: packageRegistry.kind,
      version: packageRegistry.version,
      packages: packageRegistry.packages.map((registeredPackage) => registeredPackage.id)
    },
    tools: {
      product: toolRegistry.product,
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

export function validateBuildContractSources({ toolRegistry, planbeePackage }, { validateToolRegistry, validateAgentPackageManifest }) {
  return [
    ...validateToolRegistry(toolRegistry.tools),
    ...validateAgentPackageManifest(planbeePackage, toolRegistry.tools)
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
  const { packageJson, workspaceManifest, securityPolicy, toolRegistry, packageRegistry, planbeePackage } = sources;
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

  assertCondition(buildManifest.package?.id === planbeePackage.id, "manifest.package.id must match PlanBee package id", errors);
  assertCondition(buildManifest.package?.version === planbeePackage.version, "manifest.package.version must match PlanBee package version", errors);
  assertCondition(
    sameJson(buildManifest.package?.modes, planbeePackage.modes.map((mode) => mode.id)),
    "manifest.package.modes must match PlanBee package modes",
    errors
  );

  assertCondition(buildManifest.packageRegistry?.kind === packageRegistry.kind, "manifest.packageRegistry.kind must match package registry", errors);
  assertCondition(buildManifest.packageRegistry?.version === packageRegistry.version, "manifest.packageRegistry.version must match package registry", errors);
  assertCondition(
    sameJson(buildManifest.packageRegistry?.packages, packageRegistry.packages.map((registeredPackage) => registeredPackage.id)),
    "manifest.packageRegistry.packages must match package registry package ids",
    errors
  );

  assertCondition(buildManifest.tools?.product === toolRegistry.product, "manifest.tools.product must match tool registry product", errors);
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
