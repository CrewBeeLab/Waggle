import type {
  AgentPackageAuthorPackageSource,
  AgentPackageAuthorPolicyRuleSource,
  AgentPackageAuthorSourceBundle,
  AgentPackageManifest,
  AgentPackagePolicy,
  AgentPackageToolRef,
  ExecutionEnvironmentType,
  IsolationProfile,
  PermissionRule,
  RuntimeAdapterId
} from "@crewbeelab/beeloop-sdk";
import { ProtectedToolPatterns, RequiredTraceEvents } from "../contracts/index.js";
import { isProtectedTool } from "./tool-registry.js";

export interface CompileAgentPackageAuthorSourceOptions {
  readonly productId?: string;
  readonly deniedTools?: readonly string[];
  readonly traceEvents?: readonly string[];
}

export interface CompileAgentPackageAuthorSourceResult {
  readonly manifest: AgentPackageManifest;
  readonly sourceFormat: "agent_package_author_sources";
  readonly compiledSchemaVersion: "beeloop.agent-package.v0.5";
  readonly warnings: readonly string[];
}

const defaultTraceEvents = RequiredTraceEvents;

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

function productIdFor(sourcePackage: AgentPackageAuthorPackageSource, options: CompileAgentPackageAuthorSourceOptions): string | undefined {
  return options.productId ?? sourcePackage.product_integration?.id ?? sourcePackage.owner?.product;
}

function isolationProfileFor(environment: ExecutionEnvironmentType | undefined): IsolationProfile | undefined {
  if (environment === "product_api") {
    return "product_api";
  }
  if (environment === "project_workspace") {
    return "workspace";
  }
  if (environment === "native_harness") {
    return "native_harness";
  }
  if (environment === "sandbox") {
    return "sandboxed";
  }
  if (environment === "eval") {
    return "eval";
  }
  return undefined;
}

function preferredAdapterFor(adapter: RuntimeAdapterId): RuntimeAdapterId {
  return adapter === "pi-core" || adapter === "pi-coding-sdk" ? "pi" : adapter;
}

function policyRuleFor(sourceRule: AgentPackageAuthorPolicyRuleSource): PermissionRule[] {
  const rules: PermissionRule[] = [];
  for (const tool of sourceRule.tools ?? []) {
    rules.push({
      match: { tool },
      decision: sourceRule.decision,
      reason: sourceRule.reason,
      ...(sourceRule.confirmation_required === undefined ? {} : { requiresHumanConfirmation: sourceRule.confirmation_required })
    });
  }
  for (const namespace of sourceRule.namespaces ?? []) {
    rules.push({
      match: { namespace },
      decision: sourceRule.decision,
      reason: sourceRule.reason,
      ...(sourceRule.confirmation_required === undefined ? {} : { requiresHumanConfirmation: sourceRule.confirmation_required })
    });
  }
  if (sourceRule.effect !== undefined || sourceRule.risk_level !== undefined) {
    rules.push({
      match: {
        ...(sourceRule.effect === undefined ? {} : { effect: sourceRule.effect }),
        ...(sourceRule.risk_level === undefined ? {} : { riskLevel: sourceRule.risk_level })
      },
      decision: sourceRule.decision,
      reason: sourceRule.reason,
      ...(sourceRule.confirmation_required === undefined ? {} : { requiresHumanConfirmation: sourceRule.confirmation_required })
    });
  }
  return rules;
}

function toolDecisionFor(toolName: string, rules: readonly AgentPackageAuthorPolicyRuleSource[]): Partial<Pick<AgentPackageToolRef, "decision" | "reason">> {
  const directRule = rules.find((rule) => rule.tools?.includes(toolName));
  if (directRule) {
    return { decision: directRule.decision, reason: directRule.reason };
  }
  const namespaceRule = rules.find((rule) => rule.namespaces?.some((namespace) => toolName === namespace || toolName.startsWith(`${namespace}.`)));
  if (namespaceRule) {
    return { decision: namespaceRule.decision, reason: namespaceRule.reason };
  }
  return { reason: "Declared in AgentPackage author tools.uses; runtime PermissionCompiler remains authoritative." };
}

function compilePolicy(source: AgentPackageAuthorSourceBundle, options: CompileAgentPackageAuthorSourceOptions): AgentPackagePolicy {
  const denyRuleTools = source.policy.permissions.rules
    .filter((rule) => rule.decision === "deny")
    .flatMap((rule) => rule.tools ?? []);
  const deniedTools = uniqueStrings([...(options.deniedTools ?? ProtectedToolPatterns), ...denyRuleTools]);
  const rules = source.policy.permissions.rules.flatMap(policyRuleFor);
  return {
    defaultDecision: "deny",
    deniedTools,
    noSelfModification: true,
    requiresUserConfirmationForBusinessWrites: true,
    longTermMemoryWrites: "proposal_only",
    defaultToolDecision: source.policy.permissions.default_tool_decision,
    rules
  };
}

export function validateAgentPackageAuthorSource(source: AgentPackageAuthorSourceBundle, options: CompileAgentPackageAuthorSourceOptions = {}): string[] {
  const errors: string[] = [];
  const sourcePackage = source.package;
  const productId = productIdFor(sourcePackage, options);

  if (source.sourceFormat !== "agent_package_author_sources") {
    errors.push("AgentPackage sourceFormat must be agent_package_author_sources");
  }
  if (sourcePackage.kind !== "agent-package") {
    errors.push("package.kind must be agent-package");
  }
  for (const [fieldName, fieldValue] of [["id", sourcePackage.id], ["version", sourcePackage.version], ["name", sourcePackage.name], ["description", sourcePackage.description]] as const) {
    if (fieldValue.length === 0) {
      errors.push(`package.${fieldName} must be a non-empty string`);
    }
  }
  if (productId === undefined || productId.length === 0) {
    errors.push("AgentPackage source must define product_integration.id, owner.product, or compiler productId option");
  }
  if (sourcePackage.package_kind === "agent" && source.agent === undefined) {
    errors.push("agent package_kind requires agent.md source");
  }
  if (sourcePackage.package_kind === "team" && source.team === undefined) {
    errors.push("team package_kind requires team.yaml source");
  }
  if (sourcePackage.tools.uses.length === 0) {
    errors.push("package.tools.uses must be non-empty");
  }
  for (const toolName of sourcePackage.tools.uses) {
    if (isProtectedTool(toolName)) {
      errors.push(`package.tools.uses contains protected tool: ${toolName}`);
    }
  }
  if (source.policy.permissions.default_tool_decision !== "deny") {
    errors.push("policy.permissions.default_tool_decision must be deny");
  }
  if (source.evals.cases.length === 0) {
    errors.push("evals.cases must be non-empty");
  }
  return errors;
}

export function compileAgentPackageAuthorSource(source: AgentPackageAuthorSourceBundle, options: CompileAgentPackageAuthorSourceOptions = {}): CompileAgentPackageAuthorSourceResult {
  const errors = validateAgentPackageAuthorSource(source, options);
  if (errors.length > 0) {
    throw new Error(`Invalid AgentPackage author source: ${errors.join("; ")}`);
  }

  const sourcePackage = source.package;
  const productId = productIdFor(sourcePackage, options) ?? "unknown-product";
  const environment = sourcePackage.runtime.environment;
  const isolationProfile = isolationProfileFor(environment);
  const supportedAdapters = uniqueStrings([sourcePackage.runtime.adapter, ...(sourcePackage.runtime.supported_adapters ?? [])]) as RuntimeAdapterId[];
  const policy = compilePolicy(source, options);
  const toolRefs = sourcePackage.tools.uses.map((toolName) => ({
    name: toolName,
    required: true,
    ...toolDecisionFor(toolName, source.policy.permissions.rules)
  }));
  const profileInstructions = source.agent?.operating_principles ?? source.team?.workflow?.stages;
  const outputSchemaRef = sourcePackage.contracts?.output?.schema_ref;

  const manifest: AgentPackageManifest = {
    schemaVersion: "beeloop.agent-package.v0.5",
    kind: "AgentPackage",
    packageId: sourcePackage.id,
    id: sourcePackage.id,
    displayName: sourcePackage.name,
    version: sourcePackage.version,
    productId,
    productIntegrationId: sourcePackage.product_integration?.id ?? productId,
    packageKind: sourcePackage.package_kind,
    runtime: {
      contract: "beeloop-agent-runtime-v0.5",
      adapter: sourcePackage.runtime.adapter,
      preferredAdapter: preferredAdapterFor(sourcePackage.runtime.adapter),
      supportedAdapters,
      ...(sourcePackage.runtime.worker_profile === undefined ? {} : { workerProfile: sourcePackage.runtime.worker_profile }),
      ...(isolationProfile === undefined ? {} : { isolationProfile })
    },
    profile: {
      role: source.agent?.role ?? source.team?.leader ?? sourcePackage.package_kind,
      mission: source.agent?.mission ?? source.team?.mission?.objective ?? sourcePackage.description,
      nonGoals: [...(source.agent?.non_goals ?? [])],
      ...(profileInstructions === undefined ? {} : { instructions: [...profileInstructions] })
    },
    toolManifest: {
      allowedTools: [...sourcePackage.tools.uses]
    },
    tools: toolRefs,
    policy,
    memoryScope: {
      runScratch: true,
      sessionWindow: true,
      longTermUserMemory: "proposal_only",
      crossWorkspaceRecall: false
    },
    session: {
      sourceFormat: source.sourceFormat,
      entrypointRef: sourcePackage.entrypoint.ref,
      policyRef: sourcePackage.policy.ref,
      evalsRef: sourcePackage.evals.ref
    },
    environment: {
      ...(environment === undefined ? {} : { type: environment, environmentType: environment }),
      ...(sourcePackage.runtime.sandbox_profile === undefined ? {} : { sandboxProfileRef: sourcePackage.runtime.sandbox_profile })
    },
    ...(outputSchemaRef === undefined ? {} : { outputContract: { schemaRef: outputSchemaRef, finalResponsePolicy: "mixed" } }),
    traceEvents: uniqueStrings([...(options.traceEvents ?? defaultTraceEvents)]),
    evals: source.evals.cases.map((evalCase) => evalCase.id)
  };

  return {
    manifest,
    sourceFormat: "agent_package_author_sources",
    compiledSchemaVersion: "beeloop.agent-package.v0.5",
    warnings: sourcePackage.projection?.targets.includes("beeloop") === false ? ["AgentPackage author projection does not include beeloop"] : []
  };
}

export const agentPackageAuthorSourceSupportPlan = {
  authorSourceFiles: ["package.yaml", "agent.md", "team.yaml", "policy.yaml", "evals.yaml", "tools.yaml", "context.yaml"],
  currentExecutableBoundary: "compile parsed AgentPackage author source bundle to beeloop.agent-package.v0.5 manifest",
  yamlParsingOwner: "control_plane_upload_adapter_or_cli",
  registryValidationOwner: "validateAgentPackageManifest",
  implementationStatus: "compiler_contract"
} as const;
