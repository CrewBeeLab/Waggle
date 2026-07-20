import type { AgentPackageAuthorSourceBundle, AgentPackageManifest, CreateProjectRequest, CreateProjectRunRequest, CreateSessionProviderProfileRequest, JsonObject, ModelCredentialRef, ModelSelection, PackageRef, PatchProjectRequest, ProductIntegrationManifest, ProjectCapabilityBindingInput, ProjectPolicy, RunModelRequest, RunProviderRequest, ToolDefinition } from "@crewbeelab/waggle-protocol";

export interface CreateSessionBody {
  readonly id?: string;
  readonly projectId?: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly environmentId?: string;
  readonly metadata?: JsonObject;
}

export interface CreateRunBody {
  readonly id?: string;
  readonly sessionId: string;
  readonly projectId?: string;
  readonly productId?: string;
  readonly workspaceId?: string;
  readonly actorUserId?: string;
  readonly inputRef?: string;
  readonly input?: JsonObject;
  readonly contextPatch?: JsonObject;
  readonly providerRequest?: RunProviderRequest;
  readonly model?: ModelSelection;
  readonly modelRequest?: RunModelRequest;
  readonly requestedAgentPackageId?: string;
  readonly requestedAgentId?: string;
  readonly idempotencyKey?: string;
}

export interface UpdateSessionBody {
  readonly metadata?: JsonObject;
}

export interface CancelRunBody {
  readonly reason?: string;
}

export interface CreateProjectSessionBody {
  readonly id?: string;
  readonly agentPackageId: string;
  readonly agentPackageVersion?: string;
  readonly actorRef: string;
  readonly metadata?: JsonObject;
}

export interface ExecuteRunBody {
  readonly workerId?: string;
  readonly poolId?: string;
}

export interface ConfirmRunBody {
  readonly proposalId: string;
  readonly decision: "confirmed" | "rejected" | "edited" | "expired";
  readonly confirmedBy: string;
  readonly productExecution?: {
    readonly status: "executed" | "skipped" | "failed";
    readonly businessEffectIds: readonly string[];
  };
  readonly metadata?: JsonObject;
}

export interface DisableProductIntegrationBody {
  readonly reason?: string;
}

export interface ExplainToolPermissionBody {
  readonly runId: string;
  readonly toolName: string;
  readonly packageId?: string;
  readonly sessionId?: string;
  readonly workspaceId?: string;
  readonly now?: string;
}

export function parseCreateSessionBody(value: unknown): CreateSessionBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const productId = readNonEmptyStringField(value, "productId");
  const projectId = readNonEmptyStringField(value, "projectId");
  const productSessionId = readNonEmptyStringField(value, "productSessionId");
  const workspaceId = readNonEmptyStringField(value, "workspaceId");
  const actorUserId = readNonEmptyStringField(value, "actorUserId");
  const packageRef = readPackageRef(value.packageRef);
  const id = readNonEmptyStringField(value, "id");
  const environmentId = readNonEmptyStringField(value, "environmentId");
  if (productId === undefined || productSessionId === undefined || workspaceId === undefined || actorUserId === undefined || packageRef === undefined) {
    return undefined;
  }
  const parsed: CreateSessionBody = {
    ...(projectId === undefined ? {} : { projectId }),
    productId,
    productSessionId,
    workspaceId,
    actorUserId,
    packageRef,
    ...(id === undefined ? {} : { id }),
    ...(environmentId === undefined ? {} : { environmentId }),
    ...(isJsonObject(value.metadata) ? { metadata: value.metadata } : {})
  };
  return parsed;
}

export function parseUpdateSessionBody(value: unknown): UpdateSessionBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  return isJsonObject(value.metadata) ? { metadata: value.metadata } : undefined;
}

export function parseCancelRunBody(value: unknown): CancelRunBody {
  if (!isJsonObject(value)) {
    return {};
  }
  const reason = readNonEmptyStringField(value, "reason");
  return reason === undefined ? {} : { reason };
}

export function parseCreateSessionProviderProfileBody(value: unknown): CreateSessionProviderProfileRequest | undefined {
  if (!isJsonObject(value)) return undefined;
  const profileName = readNonEmptyStringField(value, "profileName");
  if (profileName === undefined) return undefined;
  const enabledOptionalTools = readStringArray(value.enabledOptionalTools);
  const enabledOptionalContexts = readStringArray(value.enabledOptionalContexts);
  const enabledOptionalCallbacks = readStringArray(value.enabledOptionalCallbacks);
  const selectedConfirmationBridge = readNonEmptyStringField(value, "selectedConfirmationBridge");
  return {
    profileName,
    ...(enabledOptionalTools === undefined ? {} : { enabledOptionalTools }),
    ...(enabledOptionalContexts === undefined ? {} : { enabledOptionalContexts }),
    ...(enabledOptionalCallbacks === undefined ? {} : { enabledOptionalCallbacks }),
    ...(selectedConfirmationBridge === undefined ? {} : { selectedConfirmationBridge }),
    ...(isJsonObject(value.policyOverrides) ? { policyOverrides: value.policyOverrides } : {})
  };
}

export function parseExecuteRunBody(value: unknown): ExecuteRunBody {
  if (!isJsonObject(value)) {
    return {};
  }
  const workerId = readNonEmptyStringField(value, "workerId");
  const poolId = readNonEmptyStringField(value, "poolId");
  return {
    ...(workerId === undefined ? {} : { workerId }),
    ...(poolId === undefined ? {} : { poolId })
  };
}

export function parseConfirmRunBody(value: unknown): ConfirmRunBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const proposalId = readNonEmptyStringField(value, "proposalId");
  const confirmedBy = readNonEmptyStringField(value, "confirmedBy");
  const decision = readConfirmationDecision(value.decision);
  if (proposalId === undefined || confirmedBy === undefined || decision === undefined) {
    return undefined;
  }
  const productExecution = readProductExecution(value.productExecution);
  return {
    proposalId,
    decision,
    confirmedBy,
    ...(productExecution === undefined ? {} : { productExecution }),
    ...(isJsonObject(value.metadata) ? { metadata: value.metadata } : {})
  };
}

export function parseCreateRunBody(value: unknown, sessionIdFromPath?: string): CreateRunBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const sessionId = sessionIdFromPath ?? readNonEmptyStringField(value, "sessionId");
  if (sessionId === undefined) {
    return undefined;
  }
  if ("runPermissionBoundaryId" in value) {
    return undefined;
  }
  if ("packageRef" in value) {
    return undefined;
  }
  const id = readNonEmptyStringField(value, "id");
  const projectId = readNonEmptyStringField(value, "projectId");
  const productId = readNonEmptyStringField(value, "productId");
  const workspaceId = readNonEmptyStringField(value, "workspaceId");
  const actorUserId = readNonEmptyStringField(value, "actorUserId");
  const inputRef = readNonEmptyStringField(value, "inputRef");
  const requestedAgentPackageId = readNonEmptyStringField(value, "agentPackageId") ?? readNonEmptyStringField(value, "requestedAgentPackageId");
  const requestedAgentId = readNonEmptyStringField(value, "agentId") ?? readNonEmptyStringField(value, "requestedAgentId");
  const model = readModelSelection(value.model);
  if ("model" in value && model === undefined) {
    return undefined;
  }
  const modelRequest = readRunModelRequest(value.modelRequest);
  if ("modelRequest" in value && modelRequest === undefined) {
    return undefined;
  }
  const idempotencyKey = readNonEmptyStringField(value, "idempotencyKey") ?? (isJsonObject(value.runOptions) ? readNonEmptyStringField(value.runOptions, "idempotencyKey") : undefined);
  if ("workerId" in value) {
    return undefined;
  }
  return {
    sessionId,
    ...(id === undefined ? {} : { id }),
    ...(projectId === undefined ? {} : { projectId }),
    ...(productId === undefined ? {} : { productId }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(actorUserId === undefined ? {} : { actorUserId }),
    ...(inputRef === undefined ? {} : { inputRef }),
    ...(isJsonObject(value.input) ? { input: value.input } : {}),
    ...(isJsonObject(value.contextPatch) ? { contextPatch: value.contextPatch } : {}),
    ...(isJsonObject(value.providerRequest) ? { providerRequest: readRunProviderRequest(value.providerRequest) } : {}),
    ...(model === undefined ? {} : { model }),
    ...(modelRequest === undefined ? {} : { modelRequest }),
    ...(requestedAgentPackageId === undefined ? {} : { requestedAgentPackageId }),
    ...(requestedAgentId === undefined ? {} : { requestedAgentId }),
    ...(idempotencyKey === undefined ? {} : { idempotencyKey })
  };
}

export function parseCreateProjectBody(value: unknown): CreateProjectRequest | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  if ("kind" in value || "source" in value || "projectType" in value || "workspace" in value) {
    return undefined;
  }
  const displayName = readNonEmptyStringField(value, "displayName");
  if (displayName === undefined) {
    return undefined;
  }
  const filesystem = readProjectFilesystemConfig(value.filesystem);
  if ("filesystem" in value && filesystem === undefined) return undefined;
  const templateId = readNonEmptyStringField(value, "templateId");
  const capabilityBindings = readProjectCapabilityBindingInputs(value.capabilityBindings);
  if ("capabilityBindings" in value && capabilityBindings === undefined) return undefined;
  const policy = isJsonObject(value.policy) ? value.policy as Partial<ProjectPolicy> : isJsonObject(value.policyOverrides) ? value.policyOverrides as Partial<ProjectPolicy> : undefined;
  return {
    displayName,
    ...readProjectExternalFields(value),
    ...(templateId === undefined ? {} : { templateId }),
    ...(isJsonObject(value.metadata) ? { metadata: value.metadata } : {}),
    ...(filesystem === undefined ? {} : { filesystem }),
    ...(capabilityBindings === undefined ? {} : { capabilityBindings }),
    ...(policy === undefined ? {} : { policy })
  };
}

export function parsePatchProjectBody(value: unknown): PatchProjectRequest | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  if ("kind" in value || "source" in value || "projectType" in value || "workspace" in value) {
    return undefined;
  }
  const displayName = readNonEmptyStringField(value, "displayName");
  const status = value.status === "active" || value.status === "archived" ? value.status : undefined;
  const patch: PatchProjectRequest = {
    ...(displayName === undefined ? {} : { displayName }),
    ...(status === undefined ? {} : { status }),
    ...readProjectExternalFields(value),
    ...(isJsonObject(value.metadata) ? { metadata: value.metadata } : {}),
    ...(isJsonObject(value.policy) ? { policy: value.policy as Partial<ProjectPolicy> } : {})
  };
  return Object.keys(patch).length === 0 ? undefined : patch;
}

export function parseCreateProjectSessionBody(value: unknown): CreateProjectSessionBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const agentPackageId = readNonEmptyStringField(value, "agentPackageId");
  const agentPackageVersion = readNonEmptyStringField(value, "agentPackageVersion");
  const actorRef = readNonEmptyStringField(value, "actorRef");
  if (agentPackageId === undefined || actorRef === undefined) {
    return undefined;
  }
  const id = readNonEmptyStringField(value, "id");
  return {
    agentPackageId,
    actorRef,
    ...(id === undefined ? {} : { id }),
    ...(agentPackageVersion === undefined ? {} : { agentPackageVersion }),
    ...(isJsonObject(value.metadata) ? { metadata: value.metadata } : {})
  };
}

export function parseCreateProjectRunBody(value: unknown, projectIdFromPath?: string): CreateProjectRunRequest | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const projectId = projectIdFromPath ?? readNonEmptyStringField(value, "projectId");
  const project = projectId === undefined ? parseCreateProjectBody(value.project) : undefined;
  const agentPackageId = readNonEmptyStringField(value, "agentPackageId");
  const agentPackageVersion = readNonEmptyStringField(value, "agentPackageVersion");
  const agentId = readNonEmptyStringField(value, "agentId");
  const actorRef = readNonEmptyStringField(value, "actorRef");
  if ((projectId === undefined && project === undefined) || actorRef === undefined || !isJsonObject(value.input)) {
    return undefined;
  }
  const contextRefs = readStringArray(value.contextRefs);
  const providerRequest = isJsonObject(value.providerRequest) ? readRunProviderRequest(value.providerRequest) : undefined;
  const modelRequest = readRunModelRequest(value.modelRequest);
  if ("modelRequest" in value && modelRequest === undefined) return undefined;
  const idempotencyKey = readNonEmptyStringField(value, "idempotencyKey");
  return {
    ...(projectId === undefined ? {} : { projectId }),
    ...(project === undefined ? {} : { project }),
    ...(agentPackageId === undefined ? {} : { agentPackageId }),
    ...(agentPackageVersion === undefined ? {} : { agentPackageVersion }),
    ...(agentId === undefined ? {} : { agentId }),
    actorRef,
    input: value.input,
    ...(contextRefs === undefined ? {} : { contextRefs }),
    ...(Array.isArray(value.requestedPermissions) && value.requestedPermissions.every(isJsonObject) ? { requestedPermissions: value.requestedPermissions } : {}),
    ...(providerRequest === undefined ? {} : { providerRequest }),
    ...(modelRequest === undefined ? {} : { modelRequest }),
    ...(isJsonObject(value.callback) ? { callback: value.callback } : {}),
    ...(isJsonObject(value.external) ? { external: readProjectRunExternal(value.external) } : {}),
    ...(idempotencyKey === undefined ? {} : { idempotencyKey })
  };
}

function readRunModelRequest(value: unknown): RunModelRequest | undefined {
  if (!isJsonObject(value)) return undefined;
  const connectionId = readNonEmptyStringField(value, "connectionId");
  const providerId = readNonEmptyStringField(value, "providerId");
  const providerKind = readModelProviderKind(value.providerKind);
  if ("providerKind" in value && providerKind === undefined) return undefined;
  const modelId = readNonEmptyStringField(value, "modelId") ?? readNonEmptyStringField(value, "model");
  const smallModelId = readNonEmptyStringField(value, "smallModelId") ?? readNonEmptyStringField(value, "small_model");
  const baseUrl = readNonEmptyStringField(value, "baseUrl") ?? readNonEmptyStringField(value, "baseURL");
  if (isUnsafeModelBaseUrl(baseUrl)) return undefined;
  const settings = readModelSettings(value.settings);
  const credential = readRunModelCredentialRequest(value.credential);
  if ("credential" in value && credential === undefined) return undefined;
  const reason = readNonEmptyStringField(value, "reason");
  const request: RunModelRequest = {
    ...(connectionId === undefined ? {} : { connectionId }),
    ...(providerId === undefined ? {} : { providerId }),
    ...(providerKind === undefined ? {} : { providerKind }),
    ...(modelId === undefined ? {} : { modelId }),
    ...(smallModelId === undefined ? {} : { smallModelId }),
    ...(baseUrl === undefined ? {} : { baseUrl }),
    ...(settings === undefined ? {} : { settings }),
    ...(credential === undefined ? {} : { credential }),
    ...(reason === undefined ? {} : { reason })
  };
  return Object.keys(request).length === 0 ? undefined : request;
}

function readModelProviderKind(value: unknown): RunModelRequest["providerKind"] | undefined {
  return value === "openai-responses" || value === "openai-chat-completions" || value === "anthropic-messages" || value === "google-generative-ai" || value === "google-vertex" || value === "bedrock-converse" || value === "openai-compatible" || value === "ollama" || value === "custom" ? value : undefined;
}

function readModelSettings(value: unknown): RunModelRequest["settings"] | undefined {
  if (!isJsonObject(value)) return undefined;
  const temperature = readNumber(value.temperature);
  const maxOutputTokens = readNumber(value.maxOutputTokens);
  const reasoningEffort: NonNullable<RunModelRequest["settings"]>["reasoningEffort"] | undefined = value.reasoningEffort === "none" || value.reasoningEffort === "low" || value.reasoningEffort === "medium" || value.reasoningEffort === "high" ? value.reasoningEffort : undefined;
  const verbosity: NonNullable<RunModelRequest["settings"]>["verbosity"] | undefined = value.verbosity === "low" || value.verbosity === "medium" || value.verbosity === "high" ? value.verbosity : undefined;
  const settings: NonNullable<RunModelRequest["settings"]> = {
    ...(temperature === undefined ? {} : { temperature }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    ...(verbosity === undefined ? {} : { verbosity })
  };
  return Object.keys(settings).length === 0 ? undefined : settings;
}

function readRunModelCredentialRequest(value: unknown): RunModelRequest["credential"] | undefined {
  if (!isJsonObject(value)) return undefined;
  if (value.type === "secret_ref") {
    const secretRef = readNonEmptyStringField(value, "secretRef");
    return secretRef === undefined ? undefined : { type: "secret_ref", secretRef };
  }
  if (value.type === "env_ref") {
    const envKey = readNonEmptyStringField(value, "envKey");
    return envKey === undefined ? undefined : { type: "env_ref", envKey };
  }
  if (value.type === "inline_api_key") {
    const apiKey = readNonEmptyStringField(value, "apiKey");
    const persist = value.persist === false ? false : undefined;
    const ttlSeconds = readNumber(value.ttlSeconds);
    if (apiKey === undefined || persist !== false) return undefined;
    return { type: "inline_api_key", apiKey, persist: false, ...(ttlSeconds === undefined ? {} : { ttlSeconds }) };
  }
  return undefined;
}

function readRunProviderRequest(value: JsonObject): RunProviderRequest {
  const requestedTools = readStringArray(value.requestedTools);
  const requestedContexts = readStringArray(value.requestedContexts);
  const requestedCallbacks = readStringArray(value.requestedCallbacks);
  const requestedConfirmationBridge = readNonEmptyStringField(value, "requestedConfirmationBridge");
  const reason = readNonEmptyStringField(value, "reason");
  return {
    ...(requestedTools === undefined ? {} : { requestedTools }),
    ...(requestedContexts === undefined ? {} : { requestedContexts }),
    ...(requestedCallbacks === undefined ? {} : { requestedCallbacks }),
    ...(requestedConfirmationBridge === undefined ? {} : { requestedConfirmationBridge }),
    ...(isJsonObject(value.contextHints) ? { contextHints: value.contextHints } : {}),
    ...(isJsonObject(value.businessEffectHints) ? { businessEffectHints: value.businessEffectHints } : {}),
    ...(reason === undefined ? {} : { reason })
  };
}

function readModelSelection(value: unknown): ModelSelection | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  if (containsForbiddenModelCredentialField(value)) {
    return undefined;
  }
  const providerId = readNonEmptyStringField(value, "providerId");
  const model = readNonEmptyStringField(value, "model");
  if (providerId === undefined || model === undefined) {
    return undefined;
  }
  const baseUrl = readNonEmptyStringField(value, "baseUrl");
  if (isUnsafeModelBaseUrl(baseUrl)) {
    return undefined;
  }
  const thinkingLevel = readThinkingLevel(value.thinkingLevel);
  const credentialRef = readModelCredentialRef(value.credentialRef);
  return {
    providerId,
    model,
    ...(baseUrl === undefined ? {} : { baseUrl }),
    ...(credentialRef === undefined ? {} : { credentialRef }),
    ...(thinkingLevel === undefined ? {} : { thinkingLevel })
  };
}

const forbiddenRawModelCredentialFields = new Set(["apikey", "providerapikey", "rawproviderkey", "providerkey", "secretkey", "accesstoken", "authorization", "bearertoken"]);

function containsForbiddenModelCredentialField(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(containsForbiddenModelCredentialField);
  }
  if (!isJsonObject(value)) {
    return false;
  }
  return Object.entries(value).some(([key, child]) => forbiddenRawModelCredentialFields.has(normalizeCredentialFieldName(key)) || containsForbiddenModelCredentialField(child));
}

function normalizeCredentialFieldName(key: string): string {
  return key.replace(/[_-]/g, "").toLowerCase();
}

export function isUnsafeModelBaseUrl(value: string | undefined): boolean {
  if (value === undefined) {
    return false;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return true;
    if (parsed.protocol === "http:" && !isLocalModelHost(parsed.hostname)) return true;
    if (parsed.username.length > 0 || parsed.password.length > 0) {
      return true;
    }
    if (isCloudMetadataHost(parsed.hostname)) return true;
    return Array.from(parsed.searchParams.keys()).some((key) => /api[_-]?key|token|secret|authorization/i.test(key));
  } catch {
    return true;
  }
}

function isLocalModelHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return normalized === "localhost" || normalized === "::1" || normalized === "host.docker.internal" || normalized.startsWith("127.");
}

function isCloudMetadataHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return normalized === "169.254.169.254" || normalized === "metadata.google.internal";
}

function readModelCredentialRef(value: unknown): ModelCredentialRef | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const kind = value.kind === "env" || value.kind === "secret_store" || value.kind === "product_integration" ? value.kind : undefined;
  const ref = readNonEmptyStringField(value, "ref");
  if (kind === undefined || ref === undefined) {
    return undefined;
  }
  const productId = readNonEmptyStringField(value, "productId");
  return { kind, ref, ...(productId === undefined ? {} : { productId }) };
}

function readThinkingLevel(value: unknown): ModelSelection["thinkingLevel"] | undefined {
  return value === "off" || value === "minimal" || value === "low" || value === "medium" || value === "high" || value === "xhigh" ? value : undefined;
}

export function parseProductIntegrationManifestBody(value: unknown): ProductIntegrationManifest | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  return value as unknown as ProductIntegrationManifest;
}

export function parseProductIntegrationPatchBody(value: unknown): Partial<ProductIntegrationManifest> | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const patch: Partial<ProductIntegrationManifest> = {};
  for (const key of ["displayName", "version", "toolProvider", "callback", "contextProvider", "confirmationBridge", "dataBoundary"] as const) {
    if (key in value) {
      Object.assign(patch, { [key]: value[key] });
    }
  }
  return Object.keys(patch).length === 0 ? undefined : patch;
}

export function parseDisableProductIntegrationBody(value: unknown): DisableProductIntegrationBody {
  if (!isJsonObject(value)) {
    return {};
  }
  const reason = readNonEmptyStringField(value, "reason");
  return reason === undefined ? {} : { reason };
}

export function parseToolDefinitionValidationBody(value: unknown): ToolDefinition | readonly ToolDefinition[] | undefined {
  if (Array.isArray(value)) {
    return value as unknown as readonly ToolDefinition[];
  }
  if (!isJsonObject(value)) {
    return undefined;
  }
  if (Array.isArray(value.tools)) {
    return value.tools as unknown as readonly ToolDefinition[];
  }
  return value as unknown as ToolDefinition;
}

export function parseExplainToolPermissionBody(value: unknown): ExplainToolPermissionBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const runId = readNonEmptyStringField(value, "runId");
  const toolName = readNonEmptyStringField(value, "toolName");
  if (runId === undefined || toolName === undefined) {
    return undefined;
  }
  const packageId = readNonEmptyStringField(value, "packageId");
  const sessionId = readNonEmptyStringField(value, "sessionId");
  const workspaceId = readNonEmptyStringField(value, "workspaceId");
  const now = readNonEmptyStringField(value, "now");
  return {
    runId,
    toolName,
    ...(packageId === undefined ? {} : { packageId }),
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(now === undefined ? {} : { now })
  };
}

export function parseAgentPackageSourceBody(value: unknown): AgentPackageManifest | AgentPackageAuthorSourceBundle | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  if (value.kind === "AgentPackage") {
    return value as unknown as AgentPackageManifest;
  }
  if (value.sourceFormat === "agent_package_author_sources") {
    return value as unknown as AgentPackageAuthorSourceBundle;
  }
  return undefined;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNonEmptyStringField(value: JsonObject, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readPackageRef(value: unknown): PackageRef | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const id = readNonEmptyStringField(value, "id");
  const version = readNonEmptyStringField(value, "version");
  return id === undefined || version === undefined ? undefined : { id, version };
}

function readProjectFilesystemConfig(value: unknown): CreateProjectRequest["filesystem"] | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const driver = value.driver === "process_local" || value.driver === "managed_workspace" || value.driver === "host_local" || value.driver === "sandbox_virtual" ? value.driver : undefined;
  if (driver === undefined) return undefined;
  const rootRef = readNonEmptyStringField(value, "rootRef");
  if ((driver === "process_local" || driver === "host_local") && rootRef === undefined) return undefined;
  const placement = value.placement === "desktop_local" || value.placement === "docker_managed" || value.placement === "server_managed" || value.placement === "docker_bind_mount" ? value.placement : undefined;
  const displayPath = readNonEmptyStringField(value, "displayPath");
  const containerPath = readNonEmptyStringField(value, "containerPath");
  const shellMode = value.shellMode === "deny" || value.shellMode === "ask" || value.shellMode === "allow" ? value.shellMode : undefined;
  const accessMode = value.accessMode === "read_only" || value.accessMode === "staged_write" || value.accessMode === "read_write" ? value.accessMode : undefined;
  return { driver, ...(placement === undefined ? {} : { placement }), ...(rootRef === undefined ? {} : { rootRef }), ...(displayPath === undefined ? {} : { displayPath }), ...(containerPath === undefined ? {} : { containerPath }), ...(accessMode === undefined ? {} : { accessMode }), ...(shellMode === undefined ? {} : { shellMode }) };
}

function readProjectCapabilityBindingInputs(value: unknown): readonly ProjectCapabilityBindingInput[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const bindings: ProjectCapabilityBindingInput[] = [];
  for (const item of value) {
    if (!isJsonObject(item)) return undefined;
    const providerId = readNonEmptyStringField(item, "providerId");
    const providerInstallationId = readNonEmptyStringField(item, "providerInstallationId");
    const capabilities = readStringArray(item.capabilities)?.filter((capability) => capability.length > 0);
    if (providerId === undefined || capabilities === undefined || capabilities.length === 0) return undefined;
    const configRef = readNonEmptyStringField(item, "configRef");
    bindings.push({
      providerId,
      ...(providerInstallationId === undefined ? {} : { providerInstallationId }),
      capabilities,
      ...(configRef === undefined ? {} : { configRef }),
      ...(isJsonObject(item.config) ? { config: item.config } : {}),
      ...(isJsonObject(item.policyOverrides) ? { policyOverrides: item.policyOverrides } : {})
    });
  }
  return bindings;
}

function readProjectRunExternal(value: JsonObject): NonNullable<CreateProjectRunRequest["external"]> {
  const labels = readStringArray(value.labels);
  const requestRef = readNonEmptyStringField(value, "requestRef");
  const featureArea = readNonEmptyStringField(value, "featureArea");
  return {
    ...(requestRef === undefined ? {} : { requestRef }),
    ...(featureArea === undefined ? {} : { featureArea }),
    ...(labels === undefined ? {} : { labels })
  };
}

function readProjectExternalFields(value: JsonObject): Pick<CreateProjectRequest, "external" | "externalRef"> {
  const externalRef = readNonEmptyStringField(value, "externalRef") ?? (isJsonObject(value.external) ? readNonEmptyStringField(value.external, "externalRef") : undefined);
  if (!isJsonObject(value.external)) return externalRef === undefined ? {} : { externalRef };
  const provider = readNonEmptyStringField(value.external, "provider");
  const tenantRef = readNonEmptyStringField(value.external, "tenantRef");
  const projectRef = readNonEmptyStringField(value.external, "projectRef");
  const external = {
    ...(provider === undefined ? {} : { provider }),
    ...(tenantRef === undefined ? {} : { tenantRef }),
    ...(projectRef === undefined ? {} : { projectRef }),
    ...(externalRef === undefined ? {} : { externalRef })
  };
  return Object.keys(external).length === 0 ? externalRef === undefined ? {} : { externalRef } : { ...(externalRef === undefined ? {} : { externalRef }), external };
}

function readStringArray(value: unknown): readonly string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : undefined;
}

function readConfirmationDecision(value: unknown): ConfirmRunBody["decision"] | undefined {
  return value === "confirmed" || value === "rejected" || value === "edited" || value === "expired" ? value : undefined;
}

function readProductExecution(value: unknown): ConfirmRunBody["productExecution"] | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const status = value.status;
  if (status !== "executed" && status !== "skipped" && status !== "failed") {
    return undefined;
  }
  if (!Array.isArray(value.businessEffectIds) || !value.businessEffectIds.every((id) => typeof id === "string")) {
    return undefined;
  }
  return { status, businessEffectIds: value.businessEffectIds };
}
