import { createHash } from "node:crypto";
import type { AgentPackageManifest, ModelConnection, ModelCredentialRecord, ModelPermissionRules, ModelSelection, RunModelRequest, RunModelSurface } from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";
import type { ModelCredentialSecretStore } from "./model-credential-store.js";
import { fingerprintModelSecret } from "./model-credential-store.js";

export interface ResolveRunModelSurfaceInput {
  readonly runId: string;
  readonly projectId?: string;
  readonly sessionId: string;
  readonly actorRef: string;
  readonly manifest: AgentPackageManifest;
  readonly defaultModel: ModelSelection;
  readonly legacyModel?: ModelSelection;
  readonly runModelRequest?: RunModelRequest;
  readonly now?: string;
}

export interface RunModelResolutionResult {
  readonly surface: RunModelSurface;
  readonly modelSelection: ModelSelection;
  readonly modelRules: ModelPermissionRules;
}

export class RunModelPolicyError extends Error {
  readonly code = "run_model_policy_denied";
  constructor(readonly details: Readonly<Record<string, unknown>>) {
    super(`Run model request denied: ${JSON.stringify(details)}`);
  }
}

export class RunModelResolverService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "modelConnections" | "modelCredentials" | "runModelSurfaces">, private readonly secretStore: ModelCredentialSecretStore | undefined, private readonly now: () => string = () => new Date().toISOString()) {}

  async resolve(input: ResolveRunModelSurfaceInput): Promise<RunModelResolutionResult> {
    const timestamp = input.now ?? this.now();
    const connection = await this.resolveConnection(input);
    const selected = resolveSelectedModel(input, connection);
    validateAllowedModel(input.manifest, selected.providerId, selected.model);
    const credential = await this.resolveCredential({ ...input, connection, providerId: selected.providerId, timestamp });
    const surface: RunModelSurface = {
      id: `rms_${input.runId}`,
      runId: input.runId,
      ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
      sessionId: input.sessionId,
      agentPackageId: input.manifest.packageId,
      actorRef: input.actorRef,
      providerId: selected.providerId,
      ...(selected.providerKind === undefined ? {} : { providerKind: selected.providerKind }),
      ...(connection === undefined ? {} : { connectionId: connection.id }),
      ...(connection?.catalogVersion === undefined ? {} : { catalogVersion: connection.catalogVersion }),
      modelId: selected.model,
      ...(input.runModelRequest?.smallModelId === undefined ? manifestSmall(input.manifest) : { smallModelId: input.runModelRequest.smallModelId }),
      ...(selected.baseUrl === undefined ? {} : { baseURLHash: stableHash(selected.baseUrl) }),
      ...(credential.secretRef === undefined ? {} : { credentialRef: credential.secretRef }),
      credentialSource: credential.source,
      ...(credential.fingerprint === undefined ? {} : { credentialFingerprint: credential.fingerprint }),
      settings: { ...(input.manifest.model?.settings ?? {}), ...(input.runModelRequest?.settings ?? {}) },
      resolvedFrom: resolvedFrom(input),
      policyHash: stableHash({ packageModel: input.manifest.model ?? {}, providerId: selected.providerId, modelId: selected.model, credentialSource: credential.source }),
      resolvedAt: timestamp,
      ...(credential.expiresAt === undefined ? {} : { expiresAt: credential.expiresAt }),
      explain: [
        { decision: "selected", source: resolvedFrom(input).at(-1) ?? "server_default", message: `Selected ${selected.providerId}/${selected.model}` },
        ...(credential.source === "run_ephemeral" ? [{ decision: "selected" as const, source: "run_model_request", message: "Inline API key stored as run-scoped ephemeral secretRef; raw key not persisted." }] : [])
      ]
    };
    await this.repositories.runModelSurfaces.upsert(surface);
    const modelRules: ModelPermissionRules = {
      runModelSurfaceId: surface.id,
      allowedProviderIds: allowedProviderIds(input.manifest, selected.providerId),
      allowedModelIds: allowedModelIds(input.manifest, selected.providerId, selected.model),
      credentialSource: surface.credentialSource,
      rawCredentialVisibleToRuntime: false
    };
    return { surface, modelSelection: selected, modelRules };
  }

  private async resolveConnection(input: ResolveRunModelSurfaceInput): Promise<ModelConnection | undefined> {
    const connectionId = input.runModelRequest?.connectionId;
    if (connectionId === undefined) return undefined;
    const connection = await this.repositories.modelConnections.get(connectionId);
    if (connection === undefined) throw new RunModelPolicyError({ reason: "model_connection_not_found", connectionId });
    if (connection.status !== "active") throw new RunModelPolicyError({ reason: "model_connection_disabled", connectionId });
    if (connection.scope.type === "project" && connection.scope.projectId !== input.projectId) throw new RunModelPolicyError({ reason: "model_connection_scope_denied", connectionId });
    if (connection.scope.type === "user" && connection.scope.userId !== input.actorRef && `user:${connection.scope.userId}` !== input.actorRef) throw new RunModelPolicyError({ reason: "model_connection_scope_denied", connectionId });
    return connection;
  }

  private async resolveCredential(input: ResolveRunModelSurfaceInput & { readonly connection: ModelConnection | undefined; readonly providerId: string; readonly timestamp: string }): Promise<{ readonly source: RunModelSurface["credentialSource"]; readonly secretRef?: string; readonly fingerprint?: string; readonly expiresAt?: string }> {
    const credential = input.runModelRequest?.credential;
    if (credential?.type === "inline_api_key") {
      if (credential.persist !== false) throw new RunModelPolicyError({ reason: "inline_model_key_must_be_run_ephemeral", persist: credential.persist });
      if (this.secretStore === undefined) throw new RunModelPolicyError({ reason: "run_ephemeral_secret_store_unavailable" });
      const stored = this.secretStore.storeRunSecret({ runId: input.runId, providerId: input.providerId, apiKey: credential.apiKey, ttlSeconds: credential.ttlSeconds ?? 7200, now: input.timestamp });
      const record: ModelCredentialRecord = {
        id: `mcred_${input.runId}_${input.providerId}`,
        providerId: input.providerId,
        scope: { type: "run", runId: input.runId },
        source: "run_ephemeral",
        secretRef: stored.secretRef,
        fingerprint: stored.fingerprint,
        ...(stored.expiresAt === undefined ? {} : { expiresAt: stored.expiresAt }),
        createdAt: input.timestamp
      };
      await this.repositories.modelCredentials.upsert(record);
      return { source: "run_ephemeral", secretRef: stored.secretRef, fingerprint: stored.fingerprint, ...(stored.expiresAt === undefined ? {} : { expiresAt: stored.expiresAt }) };
    }
    if (credential?.type === "secret_ref") return { source: "secret_store", secretRef: credential.secretRef, fingerprint: stableHash(credential.secretRef).slice(0, 23) };
    if (credential?.type === "env_ref") return { source: "env", secretRef: `env://${credential.envKey}`, fingerprint: fingerprintModelSecret(credential.envKey) };
    if (input.connection?.credential.type === "secret_ref") return { source: "secret_store", secretRef: input.connection.credential.secretRef, fingerprint: stableHash(input.connection.credential.secretRef).slice(0, 23) };
    if (input.connection?.credential.type === "env_ref") return { source: "env", secretRef: `env://${input.connection.credential.envKey}`, fingerprint: fingerprintModelSecret(input.connection.credential.envKey) };
    const ref = input.legacyModel?.credentialRef ?? input.defaultModel.credentialRef;
    if (ref?.kind === "env") return { source: "env", secretRef: `env://${ref.ref}`, fingerprint: fingerprintModelSecret(ref.ref) };
    if (ref?.kind === "secret_store") return { source: "secret_store", secretRef: ref.ref, fingerprint: stableHash(ref.ref).slice(0, 23) };
    if (ref?.kind === "product_integration") return { source: "secret_store", secretRef: ref.ref, fingerprint: stableHash(ref.ref).slice(0, 23) };
    return { source: input.providerId === "local_faux" ? "none" : "none" };
  }
}

function resolveSelectedModel(input: ResolveRunModelSurfaceInput, connection: ModelConnection | undefined): ModelSelection {
  const packageDefault = input.manifest.model?.default;
  const run = input.runModelRequest;
  if (connection !== undefined) {
    if (run?.providerId !== undefined || run?.providerKind !== undefined || run?.baseUrl !== undefined || run?.credential !== undefined) {
      throw new RunModelPolicyError({ reason: "model_connection_cannot_be_combined_with_inline_provider_fields", connectionId: connection.id });
    }
    const modelId = run?.modelId ?? connection.defaultModelId;
    if (modelId === undefined || connection.models[modelId] === undefined) throw new RunModelPolicyError({ reason: "model_not_available_on_connection", connectionId: connection.id, modelId });
    const definition = connection.models[modelId];
    return {
      providerId: connection.providerId,
      providerKind: definition?.providerKind ?? connection.providerKind,
      model: modelId,
      ...(connection.baseURL === undefined ? {} : { baseUrl: connection.baseURL }),
      ...credentialRefForRuntime(input, run, connection),
      ...((input.legacyModel?.thinkingLevel ?? input.defaultModel.thinkingLevel) === undefined ? {} : { thinkingLevel: input.legacyModel?.thinkingLevel ?? input.defaultModel.thinkingLevel })
    };
  }
  const base = input.legacyModel ?? (packageDefault === undefined ? input.defaultModel : { providerId: packageDefault.provider, model: packageDefault.model });
  return {
    providerId: run?.providerId ?? base.providerId,
    ...((run?.providerKind ?? base.providerKind) === undefined ? {} : { providerKind: run?.providerKind ?? base.providerKind }),
    model: run?.modelId ?? base.model,
    ...((run?.baseUrl ?? base.baseUrl) === undefined ? {} : { baseUrl: run?.baseUrl ?? base.baseUrl }),
    ...credentialRefForRuntime(input, run),
    ...((input.legacyModel?.thinkingLevel ?? input.defaultModel.thinkingLevel) === undefined ? {} : { thinkingLevel: input.legacyModel?.thinkingLevel ?? input.defaultModel.thinkingLevel })
  };
}

function credentialRefForRuntime(input: ResolveRunModelSurfaceInput, run: RunModelRequest | undefined, connection?: ModelConnection): Pick<ModelSelection, "credentialRef"> | Record<string, never> {
  const credential = run?.credential;
  if (credential?.type === "env_ref") return { credentialRef: { kind: "env", ref: credential.envKey } };
  if (credential?.type === "secret_ref") return { credentialRef: { kind: "secret_store", ref: credential.secretRef } };
  if (credential?.type === "inline_api_key") return { credentialRef: { kind: "secret_store", ref: `secret://waggle/runs/${input.runId}/model/${run?.providerId ?? input.manifest.model?.default?.provider ?? input.legacyModel?.providerId ?? input.defaultModel.providerId}` } };
  if (connection?.credential.type === "env_ref") return { credentialRef: { kind: "env", ref: connection.credential.envKey } };
  if (connection?.credential.type === "secret_ref") return { credentialRef: { kind: "secret_store", ref: connection.credential.secretRef } };
  return input.legacyModel?.credentialRef === undefined ? (input.defaultModel.credentialRef === undefined ? {} : { credentialRef: input.defaultModel.credentialRef }) : { credentialRef: input.legacyModel.credentialRef };
}

function validateAllowedModel(manifest: AgentPackageManifest, providerId: string, modelId: string): void {
  const allowed = manifest.model?.allowed;
  if (allowed === undefined || allowed.length === 0) return;
  const provider = allowed.find((entry) => entry.provider === providerId);
  if (provider === undefined || !provider.models.includes(modelId)) throw new RunModelPolicyError({ providerId, modelId, allowed });
}

function allowedProviderIds(manifest: AgentPackageManifest, selectedProviderId: string): readonly string[] {
  return manifest.model?.allowed?.map((entry) => entry.provider) ?? [selectedProviderId];
}

function allowedModelIds(manifest: AgentPackageManifest, selectedProviderId: string, selectedModelId: string): readonly string[] {
  return manifest.model?.allowed?.find((entry) => entry.provider === selectedProviderId)?.models ?? [selectedModelId];
}

function manifestSmall(manifest: AgentPackageManifest): Pick<RunModelSurface, "smallModelId"> | Record<string, never> {
  return manifest.model?.small === undefined ? {} : { smallModelId: manifest.model.small.model };
}

function resolvedFrom(input: ResolveRunModelSurfaceInput): RunModelSurface["resolvedFrom"] {
  return [
    ...(input.manifest.model?.default === undefined ? [] : ["agent_package_default" as const]),
    ...(input.legacyModel === undefined ? [] : ["run_model_request" as const]),
    ...(input.runModelRequest === undefined ? [] : ["run_model_request" as const]),
    ...(input.manifest.model?.default !== undefined || input.legacyModel !== undefined || input.runModelRequest !== undefined ? [] : ["server_default" as const])
  ];
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}
