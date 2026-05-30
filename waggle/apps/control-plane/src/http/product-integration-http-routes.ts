import {
  ProductIntegrationAlreadyExistsError,
  ProductIntegrationNotFoundError,
  ProductIntegrationValidationError
} from "@crewbeelab/waggle-core";
import type { FastifyInstance, FastifyReply } from "fastify";
import {
  parseDisableProductIntegrationBody,
  parseProductIntegrationManifestBody,
  parseProductIntegrationPatchBody
} from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterProductIntegrationHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface ProductIntegrationParams {
  readonly productId: string;
}

export function registerProductIntegrationHttpRoutes({ app, services }: RegisterProductIntegrationHttpRoutesInput): void {
  app.post("/waggle/v1/product-integrations", async (request, reply) => {
    const manifest = parseProductIntegrationManifestBody(request.body);
    if (manifest === undefined) {
      return reply.code(400).send({ error: "invalid_product_integration_request" });
    }

    try {
      const record = await services.productIntegrations.register({ manifest });
      return reply.code(201).send(record);
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });

  app.get("/waggle/v1/product-integrations", async () => ({
    productIntegrations: await services.productIntegrations.list()
  }));

  app.get<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.productId);
    if (record === undefined) {
      return reply.code(404).send({ error: "product_integration_not_found", productId: request.params.productId });
    }
    return record;
  });

  app.patch<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId", async (request, reply) => {
    const patch = parseProductIntegrationPatchBody(request.body);
    if (patch === undefined) {
      return reply.code(400).send({ error: "invalid_product_integration_patch" });
    }

    try {
      return await services.productIntegrations.update({ productId: request.params.productId, patch });
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });

  app.post<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId/verify", async (request, reply) => {
    try {
      const record = await services.productIntegrations.verify(request.params.productId);
      return { productIntegration: record, verification: record.verification };
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });

  app.get<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId/tools", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.productId);
    if (record === undefined) {
      return reply.code(404).send({ error: "product_integration_not_found", productId: request.params.productId });
    }
    const tools = (await services.tools.list())
      .filter((tool) => record.manifest.toolProvider.allowedToolNamespaces.some((namespace) => tool.name.startsWith(namespace.endsWith(".*") ? namespace.slice(0, -1) : namespace)));
    return { tools };
  });

  app.post<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId/disable", async (request, reply) => {
    const body = parseDisableProductIntegrationBody(request.body);
    try {
      return await services.productIntegrations.disable({ productId: request.params.productId, ...body });
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });
}

function sendProductIntegrationError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof ProductIntegrationValidationError) {
    return reply.code(400).send({ error: "invalid_product_integration", errors: error.errors });
  }
  if (error instanceof ProductIntegrationAlreadyExistsError) {
    return reply.code(409).send({ error: "product_integration_already_exists", productId: error.productId });
  }
  if (error instanceof ProductIntegrationNotFoundError) {
    return reply.code(404).send({ error: "product_integration_not_found", productId: error.productId });
  }
  throw error;
}
