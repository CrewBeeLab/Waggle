import { createHash } from "node:crypto";
import { sdkJsonSchemaContracts, sdkSchemaDescriptors, waggleErrorCodeRegistry } from "@crewbeelab/waggle-protocol";
import type { JsonObject, JsonSchema } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance } from "fastify";
import type { ControlPlaneConfig } from "../config.js";
import { controlPlaneRoutes } from "../routes/index.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterSystemHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly config: ControlPlaneConfig;
  readonly services: ControlPlaneServices;
}

export function registerSystemHttpRoutes({ app, config, services }: RegisterSystemHttpRoutesInput): void {
  app.get("/waggle/v1/client/bootstrap", async () => ({
    server: {
      version: "0.7.0",
      apiVersion: "waggle.v1",
      protocolVersion: "waggle.v1alpha7"
    },
    capabilities: {
      eventStream: "sse",
      pollingEvents: true,
      runProgress: { version: "v1", minimumIntervalMs: 15_000, fields: ["phase", "lastProgressAt"] },
      confirmation: true,
      projects: true,
      projectFirstRuns: true,
      permissionExplain: true,
      trace: true,
      audit: true,
      modelCatalog: true,
      modelConnections: true,
      activeTaskSnapshot: true,
      taskAttentionFeed: true,
      governedRunEvidence: { version: "v1", maximumPageSize: 50 },
      artifactCenter: true,
      artifactContent: true,
      artifactDownload: true,
      artifactRichPreview: false,
      artifactExport: false,
      desktopSidecar: false,
      workerPool: true,
      sandbox: false
    },
    defaults: {
      routePrefix: "/waggle/v1",
      localMode: "http_sidecar",
      embeddedFetch: false
    }
  }));

  app.get("/waggle/v1/client/compatibility", async () => ({
    compatibility: createCompatibilityMetadata(),
    storage: {
      ...services.storageProfileInfo(),
      health: await services.storageHealth()
    },
    runtime: {
      defaultAdapter: "pi-core",
      toolProxyOnly: true,
      builtinToolsDisabled: true
    },
    streaming: {
      preferred: "sse",
      fallback: "polling",
      resumeBySequence: true,
      runProgress: { version: "v1", minimumIntervalMs: 15_000, fields: ["phase", "lastProgressAt"] }
    },
    warnings: [
      "Desktop sidecar lifecycle is not implemented in P0; clients connect to an existing Control Plane HTTP endpoint."
    ]
  }));

  app.get("/waggle/v1/health", async () => ({
    status: "ok",
    appName: config.appName,
    storage: await services.storageHealth(),
    ordinaryUserHarnessUi: config.ordinaryUserHarnessUi
  }));

  app.get("/waggle/v1/doctor", async () => ({
    status: "ok",
    compatibility: createCompatibilityMetadata(),
    storage: {
      ...services.storageProfileInfo(),
      health: await services.storageHealth()
    },
    runtime: {
      defaultAdapter: "pi-core",
      toolProxyOnly: true,
      runner: "local_runner_worker",
      sandboxDefault: "disabled"
    },
    streaming: {
      preferred: "sse",
      fallback: "polling",
      resumeBySequence: true,
      runProgress: { version: "v1", minimumIntervalMs: 15_000, fields: ["phase", "lastProgressAt"] }
    },
    checks: [
      { code: "WAGGLE_CONTROL_PLANE_READY", level: "ok", message: "Control Plane HTTP/SSE surface is available." },
      { code: "WAGGLE_TOOL_PROXY_REQUIRED", level: "ok", message: "Runtime tool execution is configured for Tool Proxy governance." }
    ],
    warnings: [
      "Desktop sidecar lifecycle is not implemented in P0; clients connect to an existing Control Plane HTTP endpoint."
    ]
  }));

  app.get("/waggle/v1/compatibility", async () => createCompatibilityMetadata());

  app.get("/waggle/v1/protocol", async () => createSchemaContractsDocument());
  app.get("/waggle/v1/dev/schema-contracts", async () => createSchemaContractsDocument());

  app.get("/waggle/v1/openapi.json", async () => createOpenApiDocument());

  app.get<{ Params: SchemaParams }>("/waggle/v1/schemas/:schemaName.json", async (request, reply) => {
    const schema = findSchemaByName(request.params.schemaName);
    if (schema === undefined) {
      return reply.code(404).send({ error: "schema_not_found", schemaName: request.params.schemaName });
    }
    return schema;
  });

  app.get("/waggle/v1/system/storage", async () => ({
    ...services.storageProfileInfo(),
    health: await services.storageHealth(),
    hidesSecrets: true
  }));

  app.get("/waggle/v1/callback-deliveries", async () => ({
    deliveries: await services.storage.repositories.callbackDeliveries.list(),
    outbox: await services.storage.repositories.outboxEvents.list()
  }));

  app.post("/waggle/v1/callback-deliveries/deliver-next", async () => services.callbackDeliveries.deliverNext());
}

interface SchemaParams {
  readonly schemaName: string;
}

function createCompatibilityMetadata(): JsonObject {
  return {
    waggleVersion: "0.7.0",
    apiVersion: "waggle.v1",
    protocolVersion: "waggle.v1alpha7",
    protocolSha: protocolSha(),
    recommendedSdk: "^0.8.0",
    supportedSdkRanges: ["^0.7.0", "^0.8.0"],
    status: "compatible",
    generatedAt: "2026-05-31T00:00:00.000Z"
  };
}

function createSchemaContractsDocument(): JsonObject {
  return {
    ...createCompatibilityMetadata(),
    schemas: sdkSchemaDescriptors,
    jsonSchemas: sdkJsonSchemaContracts.map((schema) => ({ id: schema.$id, schema }))
  };
}

export function createOpenApiDocument(): JsonObject {
  return {
    openapi: "3.1.0",
    info: {
      title: "Waggle Control Plane API",
      version: "0.7.0",
      description: "HTTP-first Waggle Control Plane API generated from protocol artifacts and route metadata."
    },
    jsonSchemaDialect: "https://json-schema.org/draft/2020-12/schema",
    servers: [{ url: "/", description: "Current Waggle Control Plane origin" }],
    tags: Array.from(new Set(controlPlaneRoutes.map((route) => route.ownerModule))).map((name) => ({ name })),
    paths: createOpenApiPaths(),
    components: createOpenApiComponents(),
    security: [{ bearerAuth: [] }]
  };
}

function createOpenApiPaths(): JsonObject {
  const paths: Record<string, JsonObject> = {};
  for (const route of controlPlaneRoutes) {
    const path = toOpenApiPath(route.path);
    const methods = paths[path] ?? {};
    methods[route.method.toLowerCase()] = compactJsonObject({
      operationId: operationIdForRoute(route.method, route.path),
      description: route.description,
      deprecated: route.deprecated === true ? true : undefined,
      tags: [route.ownerModule],
      parameters: routeParameters(route.method, route.path),
      requestBody: requestBodyForRoute(route.method, route.path),
      responses: responsesForRoute(route.method, route.path),
      security: route.path.startsWith("/waggle/console") ? [] : [{ bearerAuth: [] }]
    });
    paths[path] = methods;
  }
  return paths;
}

function createOpenApiComponents(): JsonObject {
  return {
    schemas: {
      ...Object.fromEntries(sdkJsonSchemaContracts.map((schema) => [schemaComponentName(schema.$id), schema])),
      ErrorResponse: {
        type: "object",
        required: ["error"],
        properties: {
          error: { type: "string", enum: waggleErrorCodeRegistry.map((entry) => entry.code) },
          message: { type: "string" }
        },
        additionalProperties: true
      },
      RunEventsResponse: {
        type: "object",
        required: ["events"],
        properties: { events: { type: "array", items: { $ref: schemaRef("RunEvent") } } }
      },
      RunTraceResponse: {
        type: "object",
        required: ["events"],
        properties: { events: { type: "array", items: { $ref: schemaRef("RunTraceEvent") } } }
      },
      AgentRunListResponse: {
        type: "object",
        required: ["runs"],
        properties: { runs: { type: "array", items: { $ref: schemaRef("AgentRunRecord") } } }
      },
      AttentionCursorExpiredResponse: {
        type: "object",
        required: ["error", "earliestCursor"],
        properties: {
          error: { const: "attention_cursor_expired" },
          earliestCursor: { type: "string" }
        }
      },
      ProtocolDocument: {
        type: "object",
        required: ["schemas", "jsonSchemas"],
        properties: {
          schemas: { type: "array", items: { type: "object" } },
          jsonSchemas: { type: "array", items: { type: "object" } }
        },
        additionalProperties: true
      }
    },
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT or product-issued token" }
    },
    responses: {
      NotFound: jsonResponse("Not found", "ErrorResponse"),
      Conflict: jsonResponse("Conflict", "ErrorResponse"),
      ValidationError: jsonResponse("Validation failed", "ErrorResponse"),
      PermissionDenied: jsonResponse("Permission denied", "ErrorResponse")
    }
  };
}

function requestBodyForRoute(method: string, path: string): JsonObject | undefined {
  if (method !== "POST" && method !== "PATCH") return undefined;
  if (path === "/waggle/v1/providers/bundles") return jsonRequestBody({ $ref: schemaRef("ProviderBundle") });
  if (path === "/waggle/v1/providers/installations") return jsonRequestBody({ $ref: schemaRef("CreateProviderInstallationRequest") });
  if (path === "/waggle/v1/provider-availability") return jsonRequestBody({ $ref: schemaRef("CreateProviderAvailabilityRequest") });
  if (path === "/waggle/v1/provider-availability/:availabilityId") return jsonRequestBody({ $ref: schemaRef("PatchProviderAvailabilityRequest") });
  if (path === "/waggle/v1/contexts/validate") return jsonRequestBody({ $ref: schemaRef("ContextDefinitionsValidationRequest") });
  const schemaName = requestSchemaNameForRoute(path);
  if (schemaName === undefined) return jsonRequestBody({ type: "object", additionalProperties: true });
  return jsonRequestBody({ $ref: schemaRef(schemaName) });
}

function requestSchemaNameForRoute(path: string): string | undefined {
  if (path === "/waggle/v1/product-integrations" || path.includes("/product-integrations/:productId")) return "ProductIntegrationManifest";
  if (path === "/waggle/v1/providers/bundles") return "ProviderBundle";
  if (path === "/waggle/v1/providers/installations") return "CreateProviderInstallationRequest";
  if (path === "/waggle/v1/provider-availability") return "CreateProviderAvailabilityRequest";
  if (path === "/waggle/v1/provider-availability/:availabilityId") return "PatchProviderAvailabilityRequest";
  if (path === "/waggle/v1/contexts/validate") return "ContextDefinitionsValidationRequest";
  if (path === "/waggle/v1/project-templates/:templateId/preview") return "ProjectTemplatePreviewRequest";
  if (path === "/waggle/v1/capabilities/validate" || path === "/waggle/v1/projects/:projectId/capabilities") return "CreateProjectCapabilityBindingRequest";
  if (path === "/waggle/v1/projects/:projectId/capabilities/:bindingId") return "PatchProjectCapabilityBindingRequest";
  if (path === "/waggle/v1/projects" || path === "/waggle/v1/projects:upsert") return "CreateProjectRequest";
  if (path === "/waggle/v1/projects/:projectId") return "CreateProjectRequest";
  if (path === "/waggle/v1/projects/:projectId/runs" || path === "/waggle/v1/runs") return "CreateProjectRunRequest";
  if (path === "/waggle/v1/sessions/:sessionId/runs") return "CreateSessionRunRequest";
  if (path === "/waggle/v1/sessions/:sessionId/provider-profile") return "CreateSessionProviderProfileRequest";
  if (path === "/waggle/v1/tools/validate") return "ToolDefinition";
  if (path.includes("/confirmations/:confirmationId/decide") || path === "/waggle/v1/confirmations/:confirmationId/decide") return "ConfirmationDecisionRequest";
  if (path.includes("/confirm")) return "ConfirmationResult";
  if (path.includes("/release")) return "ReleaseRequest";
  if (path.includes("/memory/propose-write")) return "MemoryRecord";
  return undefined;
}

function responsesForRoute(method: string, path: string): JsonObject {
  const success = successResponseForRoute(method, path);
  return {
    "200": success,
    "201": success,
    "400": { $ref: "#/components/responses/ValidationError" },
    "403": { $ref: "#/components/responses/PermissionDenied" },
    "404": { $ref: "#/components/responses/NotFound" },
    "409": { $ref: "#/components/responses/Conflict" },
    ...(path === "/waggle/v1/attention" ? { "410": jsonResponse("Attention cursor is older than retained source history", "AttentionCursorExpiredResponse") } : {}),
    ...(path === "/waggle/v1/runs/:runId/governed-evidence" ? { "410": jsonResponse("Governed Evidence is no longer available for this Project or Session", "ErrorResponse") } : {}),
    ...(path.includes("/artifacts") ? { "410": jsonResponse("Artifact or Project lifecycle no longer permits access", "ErrorResponse") } : {}),
    ...(path.endsWith("/artifacts/:artifactId/content") ? {
      "413": jsonResponse("Requested artifact chunk exceeds the public byte bound", "ErrorResponse"),
      "415": jsonResponse("Artifact is download-only and cannot use safe-text preview", "ErrorResponse"),
      "416": jsonResponse("Artifact byte range is not satisfiable", "ErrorResponse")
    } : {}),
    default: jsonResponse("Unexpected error", "ErrorResponse")
  };
}

function successResponseForRoute(method: string, path: string): JsonObject {
  if (path.endsWith("/events/stream") || path.endsWith("/events:stream")) {
    return {
      description: "Server-sent RunEvent stream",
      content: { "text/event-stream": { schema: { type: "string" } } }
    };
  }
  const schemaName = responseSchemaNameForRoute(method, path);
  return schemaName === undefined ? jsonResponse("OK") : jsonResponse("OK", schemaName);
}

function responseSchemaNameForRoute(method: string, path: string): string | undefined {
  if (path === "/waggle/v1/protocol") return "ProtocolDocument";
  if (method === "GET" && path === "/waggle/v1/active-tasks") return "ActiveTaskSnapshotResponse";
  if (method === "GET" && path === "/waggle/v1/attention") return "TaskAttentionFeedResponse";
  if (method === "POST" && path === "/waggle/v1/providers/bundles") return "ProviderBundleRegistryRecord";
  if (method === "GET" && path === "/waggle/v1/providers/bundles") return "ProviderBundlesResponse";
  if (method === "GET" && path === "/waggle/v1/providers/bundles/:providerId") return "ProviderBundleRegistryRecord";
  if (method === "POST" && path === "/waggle/v1/providers/installations") return "ProviderInstallation";
  if (method === "GET" && path === "/waggle/v1/providers/installations") return "ProviderInstallationsResponse";
  if (method === "GET" && path === "/waggle/v1/providers/installations/:installationId") return "ProviderInstallation";
  if (method === "POST" && path === "/waggle/v1/providers/installations/:installationId/verify") return "ProviderInstallation";
  if (method === "POST" && path === "/waggle/v1/providers/installations/:installationId/suspend") return "ProviderInstallation";
  if (method === "POST" && path === "/waggle/v1/providers/installations/:installationId/deprecate") return "ProviderInstallation";
  if (method === "POST" && path === "/waggle/v1/provider-availability") return "ProviderAvailability";
  if (method === "GET" && path === "/waggle/v1/provider-availability") return "ProviderAvailabilityResponse";
  if (method === "PATCH" && path === "/waggle/v1/provider-availability/:availabilityId") return "ProviderAvailability";
  if (method === "POST" && path === "/waggle/v1/provider-availability/:availabilityId/disable") return "ProviderAvailability";
  if (method === "GET" && path === "/waggle/v1/providers/:providerId/tools") return "ProviderToolsResponse";
  if (method === "GET" && path === "/waggle/v1/providers/:providerId/contexts") return "ProviderContextsResponse";
  if (method === "POST" && path === "/waggle/v1/contexts/validate") return "ContextDefinitionsValidationResponse";
  if (method === "GET" && path === "/waggle/v1/project-templates") return "ProjectTemplatesResponse";
  if (method === "GET" && path === "/waggle/v1/project-templates/:templateId") return "ProjectTemplate";
  if (method === "POST" && path === "/waggle/v1/project-templates/:templateId/preview") return "ProjectTemplatePreviewResponse";
    if (method === "GET" && path === "/waggle/v1/capabilities") return "CapabilityDefinitionsResponse";
    if (method === "GET" && path === "/waggle/v1/projects") return "ListProjectsResponse";
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/capabilities") return "ProjectCapabilityBindingsResponse";
  if ((method === "POST" && path === "/waggle/v1/projects/:projectId/capabilities") || (method === "PATCH" && path === "/waggle/v1/projects/:projectId/capabilities/:bindingId") || (method === "POST" && path === "/waggle/v1/projects/:projectId/capabilities/:bindingId/disable")) return "ProjectCapabilityBindingResponse";
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/filesystem") return "ProjectFilesystemResponse";
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/files") return "ProjectFilesResponse";
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/files/content") return "ProjectFileContentResponse";
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/artifacts") return "ProjectArtifactsResponse";
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/artifacts/:artifactId/content") return "ProjectArtifactContentResponse";
  if ((method === "POST" && path === "/waggle/v1/projects/:projectId/filesystem/bind") || (method === "POST" && path === "/waggle/v1/projects/:projectId/filesystem/verify")) return "ProjectFilesystemVerificationResponse";
  if (method === "POST" && path === "/waggle/v1/sessions/:sessionId/runs") return "AgentRunRecord";
  if (method === "GET" && path === "/waggle/v1/sessions/:sessionId/runs") return "AgentRunListResponse";
  if (path === "/waggle/v1/sessions/:sessionId/provider-profile") return "SessionProviderProfile";
  if (method === "GET" && path === "/waggle/v1/runs/:runId") return "AgentRunRecord";
  if (path === "/waggle/v1/runs/:runId/events") return "RunEventsResponse";
  if (path === "/waggle/v1/runs/:runId/trace") return "RunTraceResponse";
  if (method === "GET" && path === "/waggle/v1/runs/:runId/governed-evidence") return "GovernedRunEvidenceResponse";
  if (path === "/waggle/v1/runs/:runId/run-permission-boundary") return "RunPermissionBoundary";
  if (path === "/waggle/v1/runs/:runId/provider-surface") return "RunProviderSurfaceResponse";
  if (path === "/waggle/v1/runs/:runId/provider-surface/explain") return "RunProviderSurfaceExplainResponse";
  if (method === "GET" && path === "/waggle/v1/runs/:runId/diffs/:diffId") return "RunDiffResponse";
  if (method === "GET" && path === "/waggle/v1/runs/:runId/diffs/:diffId/files/:path") return "RunDiffFileResponse";
  if (path === "/waggle/v1/schemas/:schemaName.json") return undefined;
  return undefined;
}

function pathParameters(path: string): readonly JsonObject[] {
  const matches = path.matchAll(/\/:([A-Za-z0-9_]+)/g);
  return Array.from(matches, (match) => ({
    name: match[1],
    in: "path",
    required: true,
    schema: { type: "string" }
  }));
}

function routeParameters(method: string, path: string): readonly JsonObject[] {
  const parameters = [...pathParameters(path)];
  if (method === "GET" && (path === "/waggle/v1/projects/:projectId/files" || path === "/waggle/v1/projects/:projectId/files/content")) {
    parameters.push({ name: "actorRef", in: "query", required: true, schema: { type: "string" } });
    parameters.push({ name: "path", in: "query", required: path.endsWith("/content"), schema: { type: "string" } });
    if (path.endsWith("/files")) {
      parameters.push({ name: "depth", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 8 } });
      parameters.push({ name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 500 } });
      parameters.push({ name: "cursor", in: "query", required: false, schema: { type: "string" } });
    } else {
      parameters.push({ name: "startLine", in: "query", required: false, schema: { type: "integer", minimum: 1 } });
      parameters.push({ name: "endLine", in: "query", required: false, schema: { type: "integer", minimum: 1 } });
      parameters.push({ name: "maxBytes", in: "query", required: false, schema: { type: "integer", minimum: 1 } });
    }
  }
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/artifacts") {
    parameters.push({ name: "actorRef", in: "query", required: false, schema: { type: "string" }, description: "Optional narrowing hint; deployment authentication remains authoritative." });
    parameters.push({ name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } });
    parameters.push({ name: "cursor", in: "query", required: false, schema: { type: "string" }, description: "Opaque stable continuation cursor." });
  }
  if (method === "GET" && path === "/waggle/v1/projects/:projectId/artifacts/:artifactId/content") {
    parameters.push({ name: "actorRef", in: "query", required: true, schema: { type: "string" } });
    parameters.push({ name: "purpose", in: "query", required: false, schema: { enum: ["preview", "download"], default: "preview" } });
    parameters.push({ name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, default: 0 } });
    parameters.push({ name: "maxBytes", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 4194304 } });
  }
  if (method === "GET" && path === "/waggle/v1/attention") {
    parameters.push({ name: "afterCursor", in: "query", required: false, schema: { type: "string" } });
    parameters.push({ name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } });
    parameters.push({ name: "actorRef", in: "query", required: false, schema: { type: "string" }, description: "Optional narrowing hint; deployment authentication remains the authorization authority." });
  }
  if (method === "GET" && path === "/waggle/v1/active-tasks") {
    parameters.push({ name: "cursor", in: "query", required: false, schema: { type: "string" }, description: "Opaque continuation cursor bound to the first page snapshot." });
    parameters.push({ name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } });
    parameters.push({ name: "actorRef", in: "query", required: false, schema: { type: "string" }, description: "Optional narrowing hint; deployment authentication remains the authorization authority." });
  }
  if (method === "GET" && path === "/waggle/v1/runs/:runId/governed-evidence") {
    parameters.push({ name: "cursor", in: "query", required: false, schema: { type: "string" }, description: "Opaque continuation cursor bound to this Run and caller narrowing scope." });
    parameters.push({ name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } });
    parameters.push({ name: "actorRef", in: "query", required: false, schema: { type: "string" }, description: "Optional narrowing hint; deployment authentication remains the authorization authority." });
  }
  return parameters;
}

function jsonRequestBody(schema: JsonObject): JsonObject {
  return {
    required: true,
    content: { "application/json": { schema } }
  };
}

function jsonResponse(description: string, schemaName?: string): JsonObject {
  return {
    description,
    content: {
      "application/json": {
        schema: schemaName === undefined ? { type: "object", additionalProperties: true } : { $ref: schemaRef(schemaName) }
      }
    }
  };
}

function schemaRef(schemaName: string): string {
  return `#/components/schemas/${schemaName}`;
}

function schemaComponentName(schemaId: unknown): string {
  const descriptor = sdkSchemaDescriptors.find((candidate) => candidate.id === schemaId);
  return descriptor?.typeName ?? String(schemaId).split(".").at(-1) ?? String(schemaId);
}

function operationIdForRoute(method: string, path: string): string {
  const parts = path.replace(/^\/waggle\/?/, "").split("/").filter((part) => part.length > 0).map((part) => part.startsWith(":") ? `by_${part.slice(1)}` : part.replace(/[^A-Za-z0-9]+/g, "_"));
  return `${method.toLowerCase()}_${parts.join("_")}`;
}

function compactJsonObject(value: Record<string, unknown>): JsonObject {
  return Object.fromEntries(Object.entries(value).filter(([, found]) => found !== undefined));
}

function findSchemaByName(schemaName: string): JsonSchema | undefined {
  return sdkJsonSchemaContracts.find((schema) => schema.$id === schemaName || schemaNameAliases(schema).includes(schemaName));
}

function schemaNameAliases(schema: JsonSchema): readonly string[] {
  const descriptor = sdkSchemaDescriptors.find((candidate) => candidate.id === schema.$id);
  if (descriptor === undefined) {
    return [];
  }
  return [descriptor.typeName, lowerFirst(descriptor.typeName), kebabCase(descriptor.typeName)];
}

function protocolSha(): string {
  return createHash("sha256").update(JSON.stringify(sdkJsonSchemaContracts)).digest("hex");
}

function toOpenApiPath(path: string): string {
  return path.replace(/\/:([A-Za-z0-9_]+)/g, "/{$1}");
}

function lowerFirst(value: string): string {
  return value.length === 0 ? value : `${value.charAt(0).toLowerCase()}${value.slice(1)}`;
}

function kebabCase(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}
