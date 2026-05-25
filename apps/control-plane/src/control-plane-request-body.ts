import type { JsonObject, PackageRef } from "@crewbeelab/beeloop-sdk";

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
  readonly runPermissionBoundaryId?: string;
  readonly workerId?: string;
}

export function parseCreateSessionBody(value: unknown): CreateSessionBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const productId = readRequiredString(value, "productId");
  const productSessionId = readRequiredString(value, "productSessionId");
  const workspaceId = readRequiredString(value, "workspaceId");
  const actorUserId = readRequiredString(value, "actorUserId");
  const packageRef = readPackageRef(value.packageRef);
  const id = readOptionalString(value, "id");
  const environmentId = readOptionalString(value, "environmentId");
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
  const sessionId = sessionIdFromPath ?? readRequiredString(value, "sessionId");
  if (sessionId === undefined) {
    return undefined;
  }
  const packageRef = readPackageRef(value.packageRef);
  const id = readOptionalString(value, "id");
  const productId = readOptionalString(value, "productId");
  const workspaceId = readOptionalString(value, "workspaceId");
  const actorUserId = readOptionalString(value, "actorUserId");
  const inputRef = readOptionalString(value, "inputRef");
  const runPermissionBoundaryId = readOptionalString(value, "runPermissionBoundaryId");
  const workerId = readOptionalString(value, "workerId");
  return {
    sessionId,
    ...(id === undefined ? {} : { id }),
    ...(productId === undefined ? {} : { productId }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(actorUserId === undefined ? {} : { actorUserId }),
    ...(packageRef === undefined ? {} : { packageRef }),
    ...(inputRef === undefined ? {} : { inputRef }),
    ...(isJsonObject(value.input) ? { input: value.input } : {}),
    ...(runPermissionBoundaryId === undefined ? {} : { runPermissionBoundaryId }),
    ...(workerId === undefined ? {} : { workerId })
  };
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRequiredString(value: JsonObject, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readOptionalString(value: JsonObject, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readPackageRef(value: unknown): PackageRef | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const id = readRequiredString(value, "id");
  const version = readRequiredString(value, "version");
  return id === undefined || version === undefined ? undefined : { id, version };
}
