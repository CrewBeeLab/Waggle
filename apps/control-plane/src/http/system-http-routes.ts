import { createHash } from "node:crypto";
import { sdkJsonSchemaContracts, sdkSchemaDescriptors } from "@crewbeelab/waggle-protocol";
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
      confirmation: true,
      projects: true,
      projectFirstRuns: true,
      permissionExplain: true,
      trace: true,
      audit: true,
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
      resumeBySequence: true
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
    recommendedSdk: "^0.7.0",
    supportedSdkRanges: ["^0.7.0"],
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

function createOpenApiDocument(): JsonObject {
  return {
    openapi: "3.1.0",
    info: {
      title: "Waggle Control Plane API",
      version: "0.7.0"
    },
    paths: createOpenApiPaths()
  };
}

function createOpenApiPaths(): JsonObject {
  const paths: Record<string, JsonObject> = {};
  for (const route of controlPlaneRoutes) {
    const path = toOpenApiPath(route.path);
    const methods = paths[path] ?? {};
    methods[route.method.toLowerCase()] = {
      description: route.description,
      tags: [route.ownerModule],
      responses: { "200": { description: "OK" } }
    };
    paths[path] = methods;
  }
  return paths;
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
  return path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

function lowerFirst(value: string): string {
  return value.length === 0 ? value : `${value.charAt(0).toLowerCase()}${value.slice(1)}`;
}

function kebabCase(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}
