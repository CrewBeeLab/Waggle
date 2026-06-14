import type {
  AgentPackageAuthorPackageSource,
  AgentPackageAuthorPolicyRuleSource,
  AgentPackageAuthorSourceBundle,
  AgentPackageAuthorTeamSource,
  AgentPackageAuthorToolSource,
  AgentPackageManifest,
  AgentPackageModelRequirement,
  AgentPackagePolicy,
  AgentPackageToolRef,
  ExecutionEnvironmentType,
  IsolationProfile,
  PermissionRule,
  RuntimeAdapterId
} from "@crewbeelab/waggle-protocol";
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
  readonly warnings: readonly string[];
}

const defaultTraceEvents = RequiredTraceEvents;
const validPackageIdPattern = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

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
  return adapter;
}

function normalizedPolicyRules(source: AgentPackageAuthorSourceBundle): AgentPackageAuthorPolicyRuleSource[] {
  return [...(source.policy.permissions?.rules ?? []), ...(source.policy.tool_permissions ?? []), ...toolSourcePermissionRules(source)];
}

function explicitPolicyRules(source: AgentPackageAuthorSourceBundle): AgentPackageAuthorPolicyRuleSource[] {
  return [...(source.policy.permissions?.rules ?? []), ...(source.policy.tool_permissions ?? [])];
}

function toolSourcePermissionRules(source: AgentPackageAuthorSourceBundle): AgentPackageAuthorPolicyRuleSource[] {
  const usedTools = new Set(source.package.tools.uses);
  return (source.tools?.tools ?? [])
    .filter((tool) => usedTools.has(tool.name))
    .map((tool) => ({
      match: tool.name,
      effect: tool.effect,
      ...(tool.risk === undefined && tool.risk_level === undefined ? {} : { risk: tool.risk ?? tool.risk_level }),
      decision: toolSourceDecision(tool),
      reason: `Declared by AgentPackage tools source for ${tool.name}.`,
      ...(tool.confirmation_required === undefined && tool.requires_confirmation === undefined && tool.direct_business_write !== true ? {} : { confirmation_required: tool.confirmation_required ?? tool.requires_confirmation ?? tool.direct_business_write })
    }));
}

function toolSourceDecision(tool: AgentPackageAuthorToolSource): "allow" | "ask" {
  if (tool.confirmation_required === true || tool.requires_confirmation === true || tool.direct_business_write === true) return "ask";
  return "allow";
}

function defaultToolDecision(source: AgentPackageAuthorSourceBundle): "deny" | undefined {
  return source.policy.default_tool_decision ?? source.policy.permissions?.default_tool_decision;
}

function policyRuleReason(sourceRule: AgentPackageAuthorPolicyRuleSource): string {
  return sourceRule.reason ?? "Declared by AgentPackage author policy.";
}

function confirmationRequired(sourceRule: AgentPackageAuthorPolicyRuleSource): boolean | undefined {
  return sourceRule.confirmation_required ?? sourceRule.confirmation?.required;
}

function policyRuleFor(sourceRule: AgentPackageAuthorPolicyRuleSource): PermissionRule[] {
  const rules: PermissionRule[] = [];
  const reason = policyRuleReason(sourceRule);
  const riskLevel = sourceRule.risk_level ?? sourceRule.risk;
  const confirmation = confirmationRequired(sourceRule);
  for (const tool of sourceRule.tools ?? []) {
    rules.push({
      match: { tool },
      decision: sourceRule.decision,
      reason,
      ...(confirmation === undefined ? {} : { requiresHumanConfirmation: confirmation })
    });
  }
  if (sourceRule.match !== undefined) {
    rules.push({
      match: { tool: sourceRule.match },
      decision: sourceRule.decision,
      reason,
      ...(confirmation === undefined ? {} : { requiresHumanConfirmation: confirmation })
    });
  }
  for (const namespace of sourceRule.namespaces ?? []) {
    rules.push({
      match: { namespace },
      decision: sourceRule.decision,
      reason,
      ...(confirmation === undefined ? {} : { requiresHumanConfirmation: confirmation })
    });
  }
  if (sourceRule.effect !== undefined || riskLevel !== undefined) {
    rules.push({
      match: {
        ...(sourceRule.effect === undefined ? {} : { effect: sourceRule.effect }),
        ...(riskLevel === undefined ? {} : { riskLevel })
      },
      decision: sourceRule.decision,
      reason,
      ...(confirmation === undefined ? {} : { requiresHumanConfirmation: confirmation })
    });
  }
  return rules;
}

function toolMatchesRule(toolName: string, rule: AgentPackageAuthorPolicyRuleSource): boolean {
  return Boolean(
    rule.tools?.includes(toolName) ||
    rule.match === toolName ||
    rule.namespaces?.some((namespace) => toolName === namespace || toolName.startsWith(`${namespace}.`))
  );
}

function toolDecisionFor(toolName: string, rules: readonly AgentPackageAuthorPolicyRuleSource[]): Partial<Pick<AgentPackageToolRef, "decision" | "reason">> {
  const rule = rules.find((candidate) => toolMatchesRule(toolName, candidate));
  if (rule) {
    return { decision: rule.decision, reason: policyRuleReason(rule) };
  }
  return { reason: "Declared in AgentPackage author tools.uses; runtime PermissionCompiler remains authoritative." };
}

function compilePolicy(source: AgentPackageAuthorSourceBundle, options: CompileAgentPackageAuthorSourceOptions): AgentPackagePolicy {
  const rulesSource = normalizedPolicyRules(source);
  const denyRuleTools = rulesSource
    .filter((rule) => rule.decision === "deny")
    .flatMap((rule) => [...(rule.tools ?? []), ...(rule.match === undefined ? [] : [rule.match])]);
  const deniedTools = uniqueStrings([...(options.deniedTools ?? ProtectedToolPatterns), ...denyRuleTools]);
  const rules = rulesSource.flatMap(policyRuleFor);
  const defaultDecision = defaultToolDecision(source);
  return {
    defaultDecision: "deny",
    deniedTools,
    noSelfModification: true,
    requiresUserConfirmationForBusinessWrites: true,
    longTermMemoryWrites: "proposal_only",
    ...(defaultDecision === undefined ? {} : { defaultToolDecision: defaultDecision }),
    rules
  };
}

function teamLeaderId(team: AgentPackageAuthorTeamSource): string {
  return typeof team.leader === "string" ? team.leader : team.leader.agent_ref;
}

function authorSourceFileForPackageKind(kind: AgentPackageAuthorPackageSource["package_kind"]): string {
  if (kind === "agent") {
    return "agent.md";
  }
  if (kind === "team") {
    return "team.yaml";
  }
  return "flow.yaml";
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
  if (!validPackageIdPattern.test(sourcePackage.id)) {
    errors.push("package.id must be lowercase and use dots for namespace and hyphens for words");
  }
  if (sourcePackage.id.includes("mode")) {
    errors.push("package.id must not encode mode; split separate capabilities into separate AgentPackages");
  }
  if (productId === undefined || productId.length === 0) {
    errors.push("AgentPackage source must define product_integration.id, owner.product, or compiler productId option");
  }
  if (sourcePackage.entrypoint.type !== sourcePackage.package_kind) {
    errors.push("package.entrypoint.type must match package.package_kind");
  }
  if (sourcePackage.package_kind === "agent" && source.agent === undefined) {
    errors.push("agent package_kind requires agent.md source");
  }
  if (sourcePackage.package_kind === "team" && source.team === undefined) {
    errors.push("team package_kind requires team.yaml source");
  }
  if (sourcePackage.package_kind === "flow" && source.flow === undefined) {
    errors.push("flow package_kind requires flow source");
  }
  if (sourcePackage.package_kind === "team" && source.team !== undefined) {
    const leader = teamLeaderId(source.team);
    if (source.team.members[leader] === undefined) {
      errors.push("team.leader must reference a member id");
    }
  }
  if (sourcePackage.package_kind === "flow" && source.flow !== undefined && !source.flow.nodes.some((node) => node.id === source.flow?.entry_node)) {
    errors.push("flow.entry_node must reference a flow node id");
  }
  if (sourcePackage.tools.uses.length === 0) {
    errors.push("package.tools.uses must be non-empty");
  }
  for (const toolName of sourcePackage.tools.uses) {
    if (isProtectedTool(toolName)) {
      errors.push(`package.tools.uses contains protected tool: ${toolName}`);
    }
  }
  if (defaultToolDecision(source) !== "deny") {
    errors.push("policy default tool decision must be deny");
  }
  for (const rule of normalizedPolicyRules(source)) {
    if (rule.decision === "deny") {
      continue;
    }
    const matchedTools = [...(rule.tools ?? []), ...(rule.match === undefined ? [] : [rule.match])];
    const protectedMatch = matchedTools.find((toolName) => isProtectedTool(toolName));
    if (protectedMatch !== undefined) {
      errors.push(`policy cannot allow or ask protected tool: ${protectedMatch}`);
    }
  }
  if (source.evals.cases.length === 0) {
    errors.push("evals.cases must be non-empty");
  }
  for (const requiredCase of source.evals.release_gate?.required_cases ?? []) {
    if (!source.evals.cases.some((evalCase) => evalCase.id === requiredCase)) {
      errors.push(`evals.release_gate.required_cases references missing case: ${requiredCase}`);
    }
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
  const policyRules = normalizedPolicyRules(source);
  const policy = compilePolicy(source, options);
  const toolRefs = sourcePackage.tools.uses.map((toolName) => ({
    name: toolName,
    required: true,
    ...toolDecisionFor(toolName, policyRules)
  }));
  const profileInstructions = source.agent?.operating_principles ?? source.team?.workflow?.stages ?? source.flow?.completion_criteria;
  const outputSchemaRef = sourcePackage.contracts?.output?.schema_ref;
  const role = source.agent?.role ?? (source.team === undefined ? undefined : teamLeaderId(source.team)) ?? source.flow?.entry_node ?? sourcePackage.package_kind;
  const mission = source.agent?.mission ?? source.team?.mission?.objective ?? source.flow?.description ?? sourcePackage.description;
  const defaultAgentId = source.agent?.id ?? (source.team === undefined ? undefined : teamLeaderId(source.team)) ?? source.flow?.entry_node ?? "default";

  const manifest: AgentPackageManifest = {
    kind: "AgentPackage",
    packageId: sourcePackage.id,
    id: sourcePackage.id,
    displayName: sourcePackage.name,
    version: sourcePackage.version,
    productId,
    productIntegrationId: sourcePackage.product_integration?.id ?? productId,
    packageKind: sourcePackage.package_kind,
    defaultAgentId,
    agents: [{
      agentId: defaultAgentId,
      displayName: sourcePackage.name,
      role: sourcePackage.package_kind === "team" ? "lead" : sourcePackage.package_kind === "flow" ? "planner" : "assistant",
      description: sourcePackage.description,
      runnable: { fromRunRequest: true, default: true },
      policyOverlay: { allowedTools: [...sourcePackage.tools.uses] }
    }],
    runtime: {
      contract: "waggle-agent-runtime",
      adapter: sourcePackage.runtime.adapter,
      preferredAdapter: preferredAdapterFor(sourcePackage.runtime.adapter),
      supportedAdapters,
      ...(sourcePackage.runtime.worker_profile === undefined ? {} : { workerProfile: sourcePackage.runtime.worker_profile }),
      ...(isolationProfile === undefined ? {} : { isolationProfile })
    },
    profile: {
      role,
      mission,
      nonGoals: [...(source.agent?.non_goals ?? [])],
      ...(profileInstructions === undefined ? {} : { instructions: [...profileInstructions] })
    },
    toolManifest: {
      allowedTools: [...sourcePackage.tools.uses]
    },
    ...compileModelRequirement(source),
    tools: toolRefs,
    policy,
    memoryScope: {
      runScratch: true,
      sessionWindow: true,
      longTermUserMemory: "proposal_only",
      crossWorkspaceRecall: false,
      authorMemoryPolicy: source.context?.memory
    },
    session: {
      sourceFormat: source.sourceFormat,
      authorSourceKind: sourcePackage.package_kind,
      authorSourceFile: authorSourceFileForPackageKind(sourcePackage.package_kind),
      entrypointRef: sourcePackage.entrypoint.ref,
      policyRef: sourcePackage.policy.ref,
      evalsRef: sourcePackage.evals.ref,
      skills: sourcePackage.skills?.uses ?? [],
      resources: source.resources ?? [],
      prompts: source.prompts ?? [],
      projection: sourcePackage.projection,
      contextPolicy: source.context,
      team: source.team,
      flow: source.flow,
      localTools: source.tools,
      releaseGate: source.evals.release_gate,
      forbiddenActions: source.policy.forbidden_actions ?? [],
      guardrails: source.policy.guardrails,
      humanReview: source.policy.human_review,
      modelContext: source.context?.model_context,
      runtimeContext: source.context?.runtime_context,
      sourceFiles: {
        package: "package.yaml",
        entrypoint: authorSourceFileForPackageKind(sourcePackage.package_kind),
        policy: sourcePackage.policy.ref,
        ...(source.tools === undefined ? {} : { tools: "tools.yaml" }),
        ...(sourcePackage.context?.ref === undefined ? {} : { context: sourcePackage.context.ref }),
        evals: sourcePackage.evals.ref
      },
      permissionSource: {
        owner: "agent_package",
        policyRules: explicitPolicyRules(source).length,
        toolSourceRules: toolSourcePermissionRules(source).length,
        defaultDecision: policy.defaultDecision
      }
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
    warnings: sourcePackage.projection?.targets.includes("waggle") === false ? ["AgentPackage author projection does not include waggle"] : []
  };
}

function compileModelRequirement(source: AgentPackageAuthorSourceBundle): Pick<AgentPackageManifest, "model"> | Record<string, never> {
  const modelRef = source.package.runtime.model ?? source.agent?.model_preference;
  if (modelRef === undefined) return {};
  const parsed = parseModelRef(modelRef);
  if (parsed === undefined) return {};
  const model: AgentPackageModelRequirement = {
    default: { provider: parsed.providerId, model: parsed.modelId },
    allowed: [{ provider: parsed.providerId, models: [parsed.modelId] }],
    credential: { source: "env_allowed", persistRunKey: false },
    settings: { reasoningEffort: "medium" }
  };
  return { model };
}

function parseModelRef(value: string): { readonly providerId: string; readonly modelId: string } | undefined {
  const separator = value.indexOf("/");
  if (separator <= 0 || separator === value.length - 1) return undefined;
  return { providerId: value.slice(0, separator), modelId: value.slice(separator + 1) };
}

export const agentPackageAuthorSourceSupportPlan = {
  authorSourceFiles: ["package.yaml", "agent.md", "team.yaml", "agents/*.md", "flow.yaml", "policy.yaml", "evals.yaml", "tools.yaml", "context.yaml", "prompts/", "resources/", "skills/"],
  currentExecutableBoundary: "compile parsed AgentPackage author source bundle to AgentPackageManifest",
  supportedTopLevelPackageKinds: ["agent", "team", "flow"],
  yamlParsingOwner: "control_plane_upload_adapter_or_cli",
  registryValidationOwner: "validateAgentPackageManifest",
  projectionOwner: "runtime_projector_future_phase"
} as const;
