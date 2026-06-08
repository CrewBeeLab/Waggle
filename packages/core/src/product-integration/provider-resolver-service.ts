import { createHash, randomUUID } from "node:crypto";
import type {
  AgentPackageManifest,
  AgentPackageProviderRequirement,
  AgentSessionRecord,
  CallbackEventDefinition,
  ConfirmationBridgeDefinition,
  ContextDefinition,
  ProjectRecord,
  ProviderAvailability,
  ProviderBundle,
  ProviderInstallation,
  ProviderPermissionRules,
  ProviderSurfaceExplain,
  RunProviderRequest,
  RunProviderSurface,
  ToolDefinition
} from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";

export class ProviderResolutionError extends Error {
  constructor(readonly code: string, message = code, readonly details: Readonly<Record<string, unknown>> = {}) {
    super(message);
    this.name = "ProviderResolutionError";
  }
}

export interface ResolveRunProviderSurfaceInput {
  readonly project?: ProjectRecord;
  readonly session: AgentSessionRecord;
  readonly runId: string;
  readonly actorRef: string;
  readonly manifest: AgentPackageManifest;
  readonly runProviderRequest?: RunProviderRequest;
}

export interface ResolveRunProviderSurfaceResult {
  readonly runProviderSurface: RunProviderSurface;
  readonly providerRules: ProviderPermissionRules;
}

export class ProviderResolverService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "providerAvailability" | "providerInstallations" | "productIntegrations" | "toolDefinitions" | "sessionProviderProfiles" | "runProviderSurfaces" | "traceEvents">, private readonly now: () => string = () => new Date().toISOString()) {}

  async resolveRunProviderSurface(input: ResolveRunProviderSurfaceInput): Promise<ResolveRunProviderSurfaceResult> {
    const timestamp = this.now();
    const requirement = providerRequirementForManifest(input.manifest);
    validateRunProviderRequest(requirement, input.runProviderRequest);
    const candidates = await this.loadCandidateInstallations(input);
    const catalog = await this.loadCatalog(candidates);
    const selected = selectCapabilities({ requirement, catalog, ...(input.runProviderRequest === undefined ? {} : { request: input.runProviderRequest }) });
    const missing = missingRequiredCapabilities(requirement, selected);
    if (missing.length > 0) {
      throw new ProviderResolutionError("provider_required_capability_missing", "Required provider capability missing", { missing });
    }

    const explain: ProviderSurfaceExplain[] = [
      { code: "provider_surface_resolved", level: "info", message: "RunProviderSurface resolved from ProviderAvailability, AgentPackage requirements, and RunProviderRequest.", details: { providerInstallationCount: candidates.length, toolCount: selected.tools.length, contextCount: selected.contexts.length } }
    ];
    if (selected.degraded.length > 0) {
      explain.push({ code: "provider_surface_optional_degraded", level: "warning", message: "Optional provider capabilities were not available for this run.", details: { degraded: selected.degraded } });
    }

    const surface: RunProviderSurface = {
      id: `rps_${randomUUID()}`,
      runId: input.runId,
      projectId: input.project?.id ?? input.session.projectId ?? "project_unknown",
      sessionId: input.session.id,
      agentPackageId: input.manifest.packageId,
      actorRef: input.actorRef,
      providerInstallations: candidates.map(({ installation }) => ({ installationId: installation.id, providerId: installation.providerId, providerVersion: installation.providerVersion, healthAtResolution: healthStatusOf(installation) })),
      tools: selected.tools.map(({ name, installation, value }) => {
        const tool = value as ToolDefinition | undefined;
        return ({
        toolName: name,
        providerId: installation.providerId,
        providerInstallationId: installation.id,
        inputSchemaHash: stableHash(tool?.inputSchema ?? {}),
        outputSchemaHash: stableHash(tool?.outputSchema ?? {}),
        effect: providerToolEffect(tool?.effect),
        riskLevel: providerRiskLevel(tool?.riskLevel),
        defaultDecision: tool?.defaultDecision === "deny" || tool?.defaultDecision === "ask" || tool?.defaultDecision === "product_confirmation_required" ? tool.defaultDecision : "allow",
        confirmationOwner: tool?.confirmationOwner ?? "none",
        idempotencyRequired: tool?.idempotencyRequired === true || tool?.effect === "write" || tool?.effect === "destructive",
        ...(tool?.redactionPolicy === undefined ? {} : { redactionPolicyRef: tool.redactionPolicy }),
        ...(tool?.auditPolicy === undefined ? {} : { auditPolicyRef: tool.auditPolicy }),
        agentCallable: tool?.agentCallable !== false,
        ...(tool?.requiresConfirmedProposal === true ? { requiresConfirmedProposal: true } : {})
      });
      }),
      contexts: selected.contexts.map(({ name, installation, value }) => {
        const context = value as ContextDefinition | undefined;
        return ({
        contextKey: name,
        providerId: installation.providerId,
        providerInstallationId: installation.id,
        type: context?.type ?? "snapshot",
        ...(context?.inputSchemaRef === undefined ? {} : { inputSchemaHash: stableHash(context.inputSchemaRef) }),
        outputSchemaHash: stableHash(context?.outputSchemaRef ?? name),
        ...(context?.maxBytes === undefined ? {} : { maxBytes: context.maxBytes }),
        ...(context?.maxItems === undefined ? {} : { maxItems: context.maxItems }),
        freshness: context?.freshness ?? "run_start",
        redactionPolicyRef: context?.redactionPolicyRef ?? `${installation.providerId}.default`,
        evidencePolicy: context?.evidencePolicy ?? "store_ref_hash"
      });
      }),
      callbacks: selected.callbacks.map(({ name, installation, value }) => {
        const callback = value as CallbackEventDefinition | undefined;
        return ({
        eventType: name,
        providerId: installation.providerId,
        providerInstallationId: installation.id,
        endpointRef: `${installation.id}:callbacks.deliver`,
        delivery: callback?.delivery ?? "outbox_retry",
        schemaHash: stableHash(callback?.schemaRef ?? name),
        idempotencyRequired: true
      });
      }),
      confirmations: selected.confirmations.map(({ name, installation, value }) => {
        const confirmation = value as ConfirmationBridgeDefinition | undefined;
        return ({
        bridgeName: name,
        providerId: installation.providerId,
        providerInstallationId: installation.id,
        proposalTypes: confirmation?.supportedProposalTypes ?? [],
        supportedDecisions: confirmation?.supportedDecisions ?? ["approve", "reject", "revise_via_chat", "expire"],
        schemaHash: stableHash(confirmation ?? name),
        confirmationOwner: "product"
      });
      }),
      policyHash: stableHash({ requirement, request: input.runProviderRequest }),
      providerSchemaHash: stableHash(catalog.map(({ bundle }) => ({ providerId: bundle.providerId, version: bundle.version, capabilities: bundle.capabilities }))),
      resolvedAt: timestamp,
      expiresAt: new Date(Date.parse(timestamp) + 15 * 60 * 1000).toISOString(),
      explain
    };
    await this.repositories.runProviderSurfaces.create(surface);
    return { runProviderSurface: surface, providerRules: providerRulesForSurface(surface) };
  }

  private async loadCandidateInstallations(input: ResolveRunProviderSurfaceInput): Promise<readonly CandidateInstallation[]> {
    const availabilities = (await this.repositories.providerAvailability.list()).filter((availability) => availability.status === "active" && matchesScope(availability, input));
    const candidates: CandidateInstallation[] = [];
    for (const availability of availabilities) {
      const installation = await this.repositories.providerInstallations.get(availability.providerInstallationId);
      if (installation === undefined || installation.status !== "active" || healthStatusOf(installation) === "critical") continue;
      candidates.push({ availability, installation });
    }
    const requirement = providerRequirementForManifest(input.manifest);
    if (hasRequiredProviderCapabilities(requirement) && candidates.length === 0) {
      throw new ProviderResolutionError("provider_availability_missing", "No active ProviderAvailability matched required provider capabilities", { projectId: input.project?.id, actorRef: input.actorRef, agentPackageId: input.manifest.packageId });
    }
    return candidates;
  }

  private async loadCatalog(candidates: readonly CandidateInstallation[]): Promise<readonly CandidateCatalog[]> {
    const result: CandidateCatalog[] = [];
    for (const candidate of candidates) {
      const registry = await this.repositories.productIntegrations.get(candidate.installation.providerId);
      const bundle = registry?.manifest.providerBundle;
      if (bundle === undefined) continue;
      result.push({ ...candidate, bundle });
    }
    return result;
  }
}

interface CandidateInstallation { readonly availability: ProviderAvailability; readonly installation: ProviderInstallation }
interface CandidateCatalog extends CandidateInstallation { readonly bundle: ProviderBundle }
interface NamedCapability<T> { readonly name: string; readonly installation: ProviderInstallation; readonly value?: T }

function providerRequirementForManifest(manifest: AgentPackageManifest): AgentPackageProviderRequirement {
  return manifest.providerRequirements ?? { agentPackageId: manifest.packageId, version: manifest.version };
}

function validateRunProviderRequest(requirement: AgentPackageProviderRequirement, request: RunProviderRequest | undefined): void {
  const declaredTools = new Set([...(requirement.requiredTools ?? []), ...(requirement.optionalTools ?? [])]);
  const declaredContexts = new Set([...(requirement.requiredContexts ?? []), ...(requirement.optionalContexts ?? [])]);
  const declaredCallbacks = new Set([...(requirement.requiredCallbacks ?? []), ...(requirement.optionalCallbacks ?? [])]);
  const declaredConfirmations = new Set([...(requirement.requiredConfirmationBridges ?? []), ...(requirement.optionalConfirmationBridges ?? [])]);
  const violations = [
    ...(request?.requestedTools ?? []).filter((item) => !declaredTools.has(item)),
    ...(request?.requestedContexts ?? []).filter((item) => !declaredContexts.has(item)),
    ...(request?.requestedCallbacks ?? []).filter((item) => !declaredCallbacks.has(item)),
    ...(request?.requestedConfirmationBridge === undefined || declaredConfirmations.has(request.requestedConfirmationBridge) ? [] : [request.requestedConfirmationBridge])
  ];
  if (violations.length > 0) throw new ProviderResolutionError("provider_request_undeclared_capability", "RunProviderRequest requested undeclared provider capabilities", { violations });
}

function hasRequiredProviderCapabilities(requirement: AgentPackageProviderRequirement): boolean {
  return (requirement.requiredTools?.length ?? 0) > 0 || (requirement.requiredContexts?.length ?? 0) > 0 || (requirement.requiredCallbacks?.length ?? 0) > 0 || (requirement.requiredConfirmationBridges?.length ?? 0) > 0;
}

function matchesScope(availability: ProviderAvailability, input: ResolveRunProviderSurfaceInput): boolean {
  if (availability.scope.type === "project") return availability.scope.projectId === input.project?.id || availability.scope.projectId === input.session.projectId;
  if (availability.scope.type === "actor") return availability.scope.actorRef === input.actorRef;
  if (availability.scope.type === "external_system") return availability.scope.externalSystemId === input.project?.external?.provider;
  if (availability.scope.type === "tenant") return availability.scope.tenantRef === input.project?.external?.tenantRef;
  return false;
}

function selectCapabilities(input: { readonly requirement: AgentPackageProviderRequirement; readonly request?: RunProviderRequest; readonly catalog: readonly CandidateCatalog[] }) {
  const tools = selectNamed(input, "tools", input.requirement.requiredTools, input.requirement.optionalTools, input.request?.requestedTools);
  const contexts = selectNamed(input, "contexts", input.requirement.requiredContexts, input.requirement.optionalContexts, input.request?.requestedContexts);
  const callbacks = selectNamed(input, "callbacks", input.requirement.requiredCallbacks, input.requirement.optionalCallbacks, input.request?.requestedCallbacks);
  const confirmationRequested = input.request?.requestedConfirmationBridge === undefined ? undefined : [input.request.requestedConfirmationBridge];
  const confirmations = selectNamed(input, "confirmations", input.requirement.requiredConfirmationBridges, input.requirement.optionalConfirmationBridges, confirmationRequested);
  const requestedOptionals = [...(input.request?.requestedTools ?? []), ...(input.request?.requestedContexts ?? []), ...(input.request?.requestedCallbacks ?? []), ...(confirmationRequested ?? [])];
  const selectedNames = new Set([...tools, ...contexts, ...callbacks, ...confirmations].map((capability) => capability.name));
  return { tools, contexts, callbacks, confirmations, degraded: requestedOptionals.filter((name) => !selectedNames.has(name)) };
}

function selectNamed<TKind extends "tools" | "contexts" | "callbacks" | "confirmations">(input: { readonly requirement: AgentPackageProviderRequirement; readonly request?: RunProviderRequest; readonly catalog: readonly CandidateCatalog[] }, kind: TKind, required: readonly string[] | undefined, optional: readonly string[] | undefined, requested: readonly string[] | undefined): readonly NamedCapability<TKind extends "tools" ? ToolDefinition : unknown>[] {
  const wanted = new Set([...(required ?? []), ...(requested ?? []).filter((name) => (optional ?? []).includes(name) || (required ?? []).includes(name))]);
  const selected: NamedCapability<unknown>[] = [];
  for (const name of wanted) {
    const match = findCapability(input.catalog, kind, name);
    if (match !== undefined) selected.push(match);
  }
  return selected as readonly NamedCapability<TKind extends "tools" ? ToolDefinition : unknown>[];
}

function findCapability(catalog: readonly CandidateCatalog[], kind: "tools" | "contexts" | "callbacks" | "confirmations", name: string): NamedCapability<unknown> | undefined {
  for (const candidate of catalog) {
    if (!availabilityAllows(candidate.availability, name, kind)) continue;
    if (kind === "tools") {
      const value = candidate.bundle.capabilities.tools?.find((tool) => tool.name === name);
      if (value !== undefined) return { name, installation: candidate.installation, value };
    } else if (kind === "contexts") {
      const value = candidate.bundle.capabilities.contexts?.find((context) => context.key === name);
      if (value !== undefined) return { name, installation: candidate.installation, value };
    } else if (kind === "callbacks") {
      const value = candidate.bundle.capabilities.callbacks?.find((callback) => callback.eventType === name);
      if (value !== undefined) return { name, installation: candidate.installation, value };
    } else {
      const value = candidate.bundle.capabilities.confirmations?.find((confirmation) => confirmation.providerId === name || confirmation.productUiContract.cardKinds.includes(name));
      if (value !== undefined) return { name, installation: candidate.installation, value };
    }
  }
  return undefined;
}

function availabilityAllows(availability: ProviderAvailability, name: string, kind: string): boolean {
  const allowed = availability.allowedCapabilities;
  if (allowed === undefined || allowed.length === 0) return true;
  return allowed.includes(name) || allowed.includes(`${name.split(".")[0]}.${kind}`) || allowed.includes(`${name.split(".")[0]}.*`);
}

function missingRequiredCapabilities(requirement: AgentPackageProviderRequirement, selected: ReturnType<typeof selectCapabilities>): readonly string[] {
  const selectedNames = new Set([...selected.tools, ...selected.contexts, ...selected.callbacks, ...selected.confirmations].map((capability) => capability.name));
  return [...(requirement.requiredTools ?? []), ...(requirement.requiredContexts ?? []), ...(requirement.requiredCallbacks ?? []), ...(requirement.requiredConfirmationBridges ?? [])].filter((name) => !selectedNames.has(name));
}

function providerRulesForSurface(surface: RunProviderSurface): ProviderPermissionRules {
  return {
    runProviderSurfaceId: surface.id,
    allowedTools: surface.tools.filter((tool) => tool.agentCallable).map((tool) => tool.toolName),
    deniedTools: surface.tools.filter((tool) => !tool.agentCallable).map((tool) => tool.toolName),
    confirmationRequiredTools: surface.tools.filter((tool) => tool.defaultDecision === "ask" || tool.defaultDecision === "product_confirmation_required").map((tool) => tool.toolName),
    allowedContexts: surface.contexts.map((context) => context.contextKey),
    allowedCallbacks: surface.callbacks.map((callback) => callback.eventType),
    confirmationOwnerByTool: Object.fromEntries(surface.tools.map((tool) => [tool.toolName, tool.confirmationOwner]))
  };
}

function healthStatusOf(installation: ProviderInstallation) {
  const status = installation.health.status;
  return typeof status === "string" && ["ok", "healthy", "degraded", "critical", "not_verified", "suspended", "unknown"].includes(status) ? status as "ok" | "healthy" | "degraded" | "critical" | "not_verified" | "suspended" | "unknown" : "unknown";
}

function providerToolEffect(value: unknown) {
  return value === "read" || value === "propose" || value === "write" || value === "destructive" || value === "execute" || value === "external" ? value : "read";
}

function providerRiskLevel(value: unknown) {
  return value === "low" || value === "medium" || value === "high" || value === "critical" ? value : "low";
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}
