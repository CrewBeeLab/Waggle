import { createDevConsoleHtml, createDevConsoleScript, devConsoleRuntimeCapabilities } from "@crewbeelab/waggle-dev-console";
import type { FastifyInstance } from "fastify";

interface RegisterDevConsoleHttpRoutesInput {
  readonly app: FastifyInstance;
}

export function registerDevConsoleHttpRoutes({ app }: RegisterDevConsoleHttpRoutesInput): void {
  app.get("/waggle/console", async (_request, reply) => {
    const asset = createDevConsoleHtml();
    return reply.type(asset.contentType).send(asset.body);
  });

  app.get("/waggle/console/app.js", async (_request, reply) => {
    const asset = createDevConsoleScript();
    return reply.type(asset.contentType).send(asset.body);
  });

  app.get("/waggle/v1/dev-console/capabilities", async () => devConsoleRuntimeCapabilities);
}
