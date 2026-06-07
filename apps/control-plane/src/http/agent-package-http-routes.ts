import { AgentPackageRegistryError } from "@crewbeelab/waggle-core";
import type { FastifyInstance, FastifyReply } from "fastify";
import { parseAgentPackageSourceBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterAgentPackageHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface PackageParams {
  readonly packageId: string;
}

interface PackageVersionParams extends PackageParams {
  readonly version: string;
}

export function registerAgentPackageHttpRoutes({ app, services }: RegisterAgentPackageHttpRoutesInput): void {
  app.get("/waggle/v1/packages", async () => ({ packages: await services.agentPackages.listPackages() }));

  app.post("/waggle/v1/packages", async (request, reply) => {
    const source = parseAgentPackageSourceBody(request.body);
    if (source === undefined) {
      return reply.code(400).send({ error: "invalid_agent_package_request" });
    }
    try {
      const version = await services.agentPackages.register({ source });
      return reply.code(201).send(version);
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });

  app.get<{ Params: PackageParams }>("/waggle/v1/packages/:packageId", async (request, reply) => {
    const manifest = await services.agentPackages.getPackage(request.params.packageId);
    if (manifest === undefined) {
      return reply.code(404).send({ error: "agent_package_not_found", packageId: request.params.packageId });
    }
    return manifest;
  });

  app.get<{ Params: PackageParams }>("/waggle/v1/packages/:packageId/versions", async (request) => ({
    versions: await services.agentPackages.listVersions(request.params.packageId)
  }));

  app.get<{ Params: PackageVersionParams }>("/waggle/v1/packages/:packageId/versions/:version", async (request, reply) => {
    const version = (await services.agentPackages.listVersions(request.params.packageId)).find((candidate) => candidate.version === request.params.version);
    if (version === undefined) {
      return reply.code(404).send({ error: "agent_package_version_not_found", packageId: request.params.packageId, version: request.params.version });
    }
    return version;
  });

  app.post<{ Params: PackageParams }>("/waggle/v1/packages/:packageId/versions", async (request, reply) => {
    const source = parseAgentPackageSourceBody(request.body);
    if (source === undefined) {
      return reply.code(400).send({ error: "invalid_agent_package_version_request" });
    }
    try {
      const version = await services.agentPackages.createVersion({ packageId: request.params.packageId, source });
      return reply.code(201).send(version);
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });

  app.post<{ Params: PackageVersionParams }>("/waggle/v1/packages/:packageId/versions/:version/validate", async (request, reply) => {
    try {
      return await services.agentPackages.validateVersion(request.params.packageId, request.params.version);
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });

  app.post<{ Params: PackageVersionParams }>("/waggle/v1/packages/:packageId/versions/:version/eval", async (request, reply) => {
    try {
      return await services.agentPackages.runMinimumEval(request.params.packageId, request.params.version);
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });

  app.post<{ Params: PackageVersionParams }>("/waggle/v1/packages/:packageId/versions/:version/release", async (request, reply) => {
    try {
      return await services.agentPackages.releaseVersion(request.params.packageId, request.params.version);
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });

  app.post<{ Params: PackageVersionParams }>("/waggle/v1/packages/:packageId/versions/:version/rollback", async (request, reply) => {
    try {
      return await services.agentPackages.rollbackToVersion(request.params.packageId, request.params.version);
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });

  app.post<{ Params: PackageVersionParams }>("/waggle/v1/packages/:packageId/versions/:version/deprecate", async (request, reply) => {
    try {
      return await services.agentPackages.deprecateVersion(request.params.packageId, request.params.version);
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });
}

function sendAgentPackageRegistryError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof AgentPackageRegistryError) {
    const statusCode = statusCodeForAgentPackageRegistryError(error.code);
    return reply.code(statusCode).send({ error: error.code, ...error.details });
  }
  throw error;
}

function statusCodeForAgentPackageRegistryError(code: string): 400 | 404 | 409 {
  if (code.endsWith("_not_found") || code === "agent_package_version_manifest_missing") {
    return 404;
  }
  if (code === "agent_package_version_already_exists" || code === "invalid_agent_package" || code === "agent_package_eval_failed") {
    return 409;
  }
  return 400;
}
