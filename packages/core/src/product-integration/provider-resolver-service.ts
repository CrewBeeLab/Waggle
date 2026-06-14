import { createHash, randomUUID } from "node:crypto";
import type {
  AgentDefinition,
  AgentPackageManifest,
  AgentPackageProviderRequirement,
  AgentSessionRecord,
  CallbackEventDefinition,
  ConfirmationBridgeDefinition,
  ContextDefinition,
  ProjectRecord,
  ProviderAvailability,
  ProviderBundle,
  ProviderCapabilityResolveOutput,
  ProviderCapabilityResolvePayload,
  ProviderInstallation,
  ProviderPermissionRules,
  ProviderSurfaceExplain,
  RunProviderRequest,
  RunProviderSurface,
  SessionProviderProfile,
  ToolDefinition
} from "@crewbeelab/waggle-protocol";
import { ProviderHttpClient, providerCredentialResolverFromEnv } from "./provider-http-client.js";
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
  readonly rootAgent?: AgentDefinition;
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
    const packageRequirement = providerRequirementForManifest(input.manifest);
    const requirement = providerRequirementForAgent(packageRequirement, input.rootAgent);
    const sessionProviderProfile = await this.loadSessionProviderProfile(input);
    const providerRequest = providerRequestForProfile(sessionProviderProfile, input.runProviderRequest);
    validateRunProviderRequest(requirement, providerRequest);
    const candidates = await this.loadCandidateInstallations(input);
    const catalog = await this.resolveProviderCatalog(input, requirement, providerRequest, sessionProviderProfile, await this.loadCatalog(candidates));
    const selected = selectCapabilities({ requirement, catalog, ...(providerRequest === undefined ? {} : { request: providerRequest }) });
    const missing = missingRequiredCapabilities(requirement, selected);
    if (missing.length > 0) {
      throw new ProviderResolutionError("provider_required_capability_missing", "Required provider capability missing", { missing });
    }

    const explain: ProviderSurfaceExplain[] = [
      { code: "provider_surface_resolved", level: "info", message: "RunProviderSurface resolved from ProviderAvailability, AgentPackage requirements, AgentDefinition overlays, RunProviderRequest, and provider capabilities.resolve responses where configured.", details: { providerInstallationCount: candidates.length, toolCount: selected.tools.length, contextCount: selected.contexts.length, ...(input.rootAgent === undefined ? {} : { rootAgentId: input.rootAgent.agentId }) } }
    ];
    if (sessionProviderProfile !== undefined) {
      explain.push({ code: "session_provider_profile_applied", level: "info", message: "SessionProviderProfile contributed optional provider capability selections.", details: { sessionProviderProfileId: sessionProviderProfile.id, profileName: sessionProviderProfile.profileName } });
    }
    for (const resolved of catalog.filter((candidate) => candidate.resolveOutput !== undefined)) {
      explain.push({ code: "provider_capabilities_resolved", level: "info", message: "Provider capabilities.resolve influenced this run provider surface.", details: { providerInstallationId: resolved.installation.id, providerId: resolved.installation.providerId, policyHints: resolved.resolveOutput?.policyHints } });
    }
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
      policyHash: stableHash({ requirement, request: providerRequest, sessionProviderProfileId: sessionProviderProfile?.id, providerPolicyHints: catalog.map((candidate) => candidate.resolveOutput?.policyHints ?? candidate.availability.policyHints) }),
      providerSchemaHash: stableHash(catalog.map(({ bundle }) => ({ providerId: bundle.providerId, version: bundle.version, capabilities: bundle.capabilities }))),
      resolvedAt: timestamp,
      expiresAt: earliestExpiry(catalog.map((candidate) => candidate.resolveOutput?.expiresAt), new Date(Date.parse(timestamp) + 15 * 60 * 1000).toISOString()),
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

  private async loadSessionProviderProfile(input: ResolveRunProviderSurfaceInput): Promise<SessionProviderProfile | undefined> {
    return (await this.repositories.sessionProviderProfiles.list()).find((profile) => profile.sessionId === input.session.id && profile.projectId === (input.project?.id ?? input.session.projectId) && profile.agentPackageId === input.manifest.packageId);
  }

  private async resolveProviderCatalog(input: ResolveRunProviderSurfaceInput, requirement: AgentPackageProviderRequirement, providerRequest: RunProviderRequest | undefined, sessionProviderProfile: SessionProviderProfile | undefined, catalog: readonly CandidateCatalog[]): Promise<readonly CandidateCatalog[]> {
    const client = new ProviderHttpClient({ now: this.now, credentialResolver: providerCredentialResolverFromEnv });
    const resolved: CandidateCatalog[] = [];
    for (const candidate of catalog) {
      const payload = providerCapabilityResolvePayload(input, requirement, providerRequest, sessionProviderProfile);
      const output = await client.resolveCapabilities({ installation: candidate.installation, payload, requirement });
      if (output !== undefined) validateCapabilityResolveOutput(candidate.bundle, output, candidate.installation);
      resolved.push(output === undefined ? candidate : { ...candidate, bundle: applyCapabilityResolveOutput(candidate.bundle, output), resolveOutput: output });
    }
    return resolved;
  }
}

interface CandidateInstallation { readonly availability: ProviderAvailability; readonly installation: ProviderInstallation }
interface CandidateCatalog extends CandidateInstallation { readonly bundle: ProviderBundle; readonly resolveOutput?: ProviderCapabilityResolveOutput }
interface NamedCapability<T> { readonly name: string; readonly installation: ProviderInstallation; readonly value?: T }

function providerRequirementForManifest(manifest: AgentPackageManifest): AgentPackageProviderRequirement {
  return manifest.providerRequirements ?? { agentPackageId: manifest.packageId, version: manifest.version };
}

function providerRequirementForAgent(requirement: AgentPackageProviderRequirement, agent: AgentDefinition | undefined): AgentPackageProviderRequirement {
  if (agent === undefined) return requirement;
  const overlay = agent.requirementsOverlay;
  const requiredTools = narrowCapabilityList(requirement.requiredTools, overlay?.requiredTools, agent.policyOverlay?.allowedTools, agent.policyOverlay?.deniedTools, "requiredTools", agent.agentId);
  const optionalTools = narrowCapabilityList(requirement.optionalTools, overlay?.optionalTools, agent.policyOverlay?.allowedTools, agent.policyOverlay?.deniedTools, "optionalTools", agent.agentId);
  const requiredContexts = narrowCapabilityList(requirement.requiredContexts, overlay?.requiredContexts, agent.policyOverlay?.allowedContexts, undefined, "requiredContexts", agent.agentId);
  const optionalContexts = narrowCapabilityList(requirement.optionalContexts, overlay?.optionalContexts, agent.policyOverlay?.allowedContexts, undefined, "optionalContexts", agent.agentId);
  return {
    ...requirement,
    ...(requiredTools === undefined ? {} : { requiredTools }),
    ...(optionalTools === undefined ? {} : { optionalTools }),
    ...(requiredContexts === undefined ? {} : { requiredContexts }),
    ...(optionalContexts === undefined ? {} : { optionalContexts }),
    ...optionalCapabilityField("requiredCallbacks", narrowCapabilityList(requirement.requiredCallbacks, overlay?.requiredCallbacks, undefined, undefined, "requiredCallbacks", agent.agentId)),
    ...optionalCapabilityField("optionalCallbacks", narrowCapabilityList(requirement.optionalCallbacks, overlay?.optionalCallbacks, undefined, undefined, "optionalCallbacks", agent.agentId)),
    ...optionalCapabilityField("requiredConfirmationBridges", narrowCapabilityList(requirement.requiredConfirmationBridges, overlay?.requiredConfirmationBridges, undefined, undefined, "requiredConfirmationBridges", agent.agentId)),
    ...optionalCapabilityField("optionalConfirmationBridges", narrowCapabilityList(requirement.optionalConfirmationBridges, overlay?.optionalConfirmationBridges, undefined, undefined, "optionalConfirmationBridges", agent.agentId))
  };
}

function optionalCapabilityField<TKey extends keyof AgentPackageProviderRequirement>(key: TKey, value: readonly string[] | undefined): Pick<AgentPackageProviderRequirement, TKey> | Record<string, never> {
  return value === undefined ? {} : { [key]: value } as Pick<AgentPackageProviderRequirement, TKey>;
}

function narrowCapabilityList(packageList: readonly string[] | undefined, overlayList: readonly string[] | undefined, allowedByPolicy: readonly string[] | undefined, deniedByPolicy: readonly string[] | undefined, field: string, agentId: string): readonly string[] | undefined {
  const packageSet = new Set(packageList ?? []);
  const selected = overlayList ?? packageList;
  if (overlayList !== undefined) {
    const excess = overlayList.filter((name) => !packageSet.has(name));
    if (excess.length > 0) throw new ProviderResolutionError("agent_requirements_exceed_package", "Agent requirementsOverlay exceeds package provider requirements", { agentId, field, excess });
  }
  if (selected === undefined) return undefined;
  const allowedSet = allowedByPolicy === undefined ? undefined : new Set(allowedByPolicy);
  const deniedSet = new Set(deniedByPolicy ?? []);
  return selected.filter((name) => (allowedSet === undefined || allowedSet.has(name)) && !deniedSet.has(name));
}

function providerCapabilityResolvePayload(input: ResolveRunProviderSurfaceInput, requirement: AgentPackageProviderRequirement, providerRequest: RunProviderRequest | undefined, sessionProviderProfile: SessionProviderProfile | undefined): ProviderCapabilityResolvePayload {
  return {
    project: {
      projectId: input.project?.id ?? input.session.projectId ?? "project_unknown",
      ...(input.project?.external?.externalRef === undefined ? {} : { externalRef: input.project.external.externalRef }),
      ...(input.project?.external === undefined ? {} : { external: { provider: input.project.external.provider, ...(input.project.external.tenantRef === undefined ? {} : { tenantRef: input.project.external.tenantRef }), ...(input.project.external.projectRef === undefined ? {} : { projectRef: input.project.external.projectRef }) } })
    },
    session: { sessionId: input.session.id, agentPackageId: input.manifest.packageId, ...(sessionProviderProfile === undefined ? {} : { sessionProviderProfileId: sessionProviderProfile.id }) },
    run: {
      runId: input.runId,
      agentPackageId: input.manifest.packageId,
      actorRef: input.actorRef,
      ...(providerRequest?.requestedTools === undefined ? {} : { requestedTools: providerRequest.requestedTools }),
      ...(providerRequest?.requestedContexts === undefined ? {} : { requestedContexts: providerRequest.requestedContexts }),
      ...(providerRequest?.requestedCallbacks === undefined ? {} : { requestedCallbacks: providerRequest.requestedCallbacks }),
      ...(providerRequest?.requestedConfirmationBridge === undefined ? {} : { requestedConfirmationBridge: providerRequest.requestedConfirmationBridge }),
      ...(providerRequest?.contextHints === undefined ? {} : { contextHints: providerRequest.contextHints })
    },
    packageRequirements: requirement,
    boundaryDraft: { confirmationOwner: defaultConfirmationOwner(requirement), directMode: defaultConfirmationOwner(requirement) === "waggle", productMode: defaultConfirmationOwner(requirement) === "product" }
  };
}

function providerRequestForProfile(profile: SessionProviderProfile | undefined, request: RunProviderRequest | undefined): RunProviderRequest | undefined {
  if (profile === undefined) return request;
  const merged: RunProviderRequest = {
    requestedTools: uniqueStrings([...(profile.enabledOptionalTools ?? []), ...(request?.requestedTools ?? [])]),
    requestedContexts: uniqueStrings([...(profile.enabledOptionalContexts ?? []), ...(request?.requestedContexts ?? [])]),
    requestedCallbacks: uniqueStrings([...(profile.enabledOptionalCallbacks ?? []), ...(request?.requestedCallbacks ?? [])]),
    ...(request?.requestedConfirmationBridge !== undefined ? { requestedConfirmationBridge: request.requestedConfirmationBridge } : profile.selectedConfirmationBridge === undefined ? {} : { requestedConfirmationBridge: profile.selectedConfirmationBridge }),
    ...(request?.contextHints === undefined ? {} : { contextHints: request.contextHints }),
    ...(request?.businessEffectHints === undefined ? {} : { businessEffectHints: request.businessEffectHints }),
    ...(request?.reason === undefined ? { reason: `SessionProviderProfile:${profile.profileName}` } : { reason: request.reason })
  };
  return Object.keys(merged).some((key) => {
    const value = merged[key as keyof RunProviderRequest];
    return Array.isArray(value) ? value.length > 0 : value !== undefined;
  }) ? merged : undefined;
}

function defaultConfirmationOwner(requirement: AgentPackageProviderRequirement): "waggle" | "product" {
  return requirement.businessEffects?.confirmationOwner === "product" ? "product" : "waggle";
}

function applyCapabilityResolveOutput(bundle: ProviderBundle, output: ProviderCapabilityResolveOutput): ProviderBundle {
  return {
    ...bundle,
    capabilities: {
      ...bundle.capabilities,
      ...(output.enabledTools === undefined ? {} : { tools: bundle.capabilities.tools?.filter((tool) => output.enabledTools?.includes(tool.name)) ?? [] }),
      ...(output.enabledContexts === undefined ? {} : { contexts: bundle.capabilities.contexts?.filter((context) => output.enabledContexts?.includes(context.key)) ?? [] }),
      ...(output.enabledCallbacks === undefined ? {} : { callbacks: bundle.capabilities.callbacks?.filter((callback) => output.enabledCallbacks?.includes(callback.eventType)) ?? [] }),
      ...(output.enabledConfirmationBridges === undefined ? {} : { confirmations: bundle.capabilities.confirmations?.filter((confirmation) => output.enabledConfirmationBridges?.includes(confirmation.providerId) || confirmation.productUiContract.cardKinds.some((cardKind) => output.enabledConfirmationBridges?.includes(cardKind))) ?? [] })
    }
  };
}

function validateCapabilityResolveOutput(bundle: ProviderBundle, output: ProviderCapabilityResolveOutput, installation: ProviderInstallation): void {
  const unknownCapabilities = [
    ...unknownCapabilityNames(output.enabledTools, bundle.capabilities.tools?.map((tool) => tool.name) ?? [], "tool"),
    ...unknownCapabilityNames(output.enabledContexts, bundle.capabilities.contexts?.map((context) => context.key) ?? [], "context"),
    ...unknownCapabilityNames(output.enabledCallbacks, bundle.capabilities.callbacks?.map((callback) => callback.eventType) ?? [], "callback"),
    ...unknownCapabilityNames(
      output.enabledConfirmationBridges,
      bundle.capabilities.confirmations?.flatMap((confirmation) => [confirmation.providerId, ...confirmation.productUiContract.cardKinds]) ?? [],
      "confirmation"
    )
  ];
  if (unknownCapabilities.length > 0) {
    throw new ProviderResolutionError("provider_resolved_unknown_capability", "Provider capabilities.resolve returned capabilities outside ProviderBundle catalog", {
      providerId: installation.providerId,
      providerInstallationId: installation.id,
      unknownCapabilities
    });
  }
}

function unknownCapabilityNames(values: readonly string[] | undefined, known: readonly string[], kind: string): readonly string[] {
  if (values === undefined) return [];
  const knownSet = new Set(known);
  return values.filter((value) => !knownSet.has(value)).map((name) => `${kind}:${name}`);
}

function earliestExpiry(values: readonly (string | undefined)[], fallback: string): string {
  return values.filter((value): value is string => value !== undefined).reduce((earliest, value) => Date.parse(value) < Date.parse(earliest) ? value : earliest, fallback);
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

function uniqueStrings(values: readonly string[]): readonly string[] {
  return Array.from(new Set(values.filter((value) => value.length > 0)));
}
