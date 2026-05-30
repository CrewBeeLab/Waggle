import type { AgentPackageAuthorSourceBundle, AgentPackageManifest, JsonObject, PackageRef, ProductIntegrationManifest, ToolDefinition } from "@crewbeelab/waggle-sdk";

export interface CreateSessionBody {
  readonly id?: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly environmentId?: string;
}

export interface CreateRunBody {
  readonly id?: string;
  readonly sessionId: string;
  readonly productId?: string;
  readonly workspaceId?: string;
  readonly actorUserId?: string;
  readonly packageRef?: PackageRef;
  readonly inputRef?: string;
  readonly input?: JsonObject;
  readonly workerId?: string;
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
  const productSessionId = readNonEmptyStringField(value, "productSessionId");
  const workspaceId = readNonEmptyStringField(value, "workspaceId");
  const actorUserId = readNonEmptyStringField(value, "actorUserId");
  const packageRef = readPackageRef(value.packageRef);
  const id = readNonEmptyStringField(value, "id");
  const environmentId = readNonEmptyStringField(value, "environmentId");
  if (productId === undefined || productSessionId === undefined || workspaceId === undefined || actorUserId === undefined || packageRef === undefined) {
    return undefined;
  }
  return {
    productId,
    productSessionId,
    workspaceId,
    actorUserId,
    packageRef,
    ...(id === undefined ? {} : { id }),
    ...(environmentId === undefined ? {} : { environmentId })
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
  const packageRef = readPackageRef(value.packageRef);
  const id = readNonEmptyStringField(value, "id");
  const productId = readNonEmptyStringField(value, "productId");
  const workspaceId = readNonEmptyStringField(value, "workspaceId");
  const actorUserId = readNonEmptyStringField(value, "actorUserId");
  const inputRef = readNonEmptyStringField(value, "inputRef");
  const workerId = readNonEmptyStringField(value, "workerId");
  return {
    sessionId,
    ...(id === undefined ? {} : { id }),
    ...(productId === undefined ? {} : { productId }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(actorUserId === undefined ? {} : { actorUserId }),
    ...(packageRef === undefined ? {} : { packageRef }),
    ...(inputRef === undefined ? {} : { inputRef }),
    ...(isJsonObject(value.input) ? { input: value.input } : {}),
    ...(workerId === undefined ? {} : { workerId })
  };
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

function readPackageRef(value: unknown): PackageRef | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const id = readNonEmptyStringField(value, "id");
  const version = readNonEmptyStringField(value, "version");
  return id === undefined || version === undefined ? undefined : { id, version };
}
