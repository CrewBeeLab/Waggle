import type { FastifyInstance } from "fastify";
import type { ControlPlaneConfig } from "./config.js";
import { registerActiveTaskHttpRoutes } from "./http/active-task-http-routes.js";
import { registerAgentPackageHttpRoutes } from "./http/agent-package-http-routes.js";
import { registerAgentRunHttpRoutes } from "./http/agent-run-http-routes.js";
import { registerAgentSessionHttpRoutes } from "./http/agent-session-http-routes.js";
import { registerAttentionHttpRoutes } from "./http/attention-http-routes.js";
import { registerGovernedEvidenceHttpRoutes } from "./http/governed-evidence-http-routes.js";
import { registerDevConsoleHttpRoutes } from "./http/dev-console-http-routes.js";
import { registerExplainHttpRoutes } from "./http/explain-http-routes.js";
import { registerGovernanceHttpRoutes } from "./http/governance-http-routes.js";
import { registerModelHttpRoutes } from "./http/model-http-routes.js";
import { registerProductIntegrationHttpRoutes } from "./http/product-integration-http-routes.js";
import { registerProjectHttpRoutes } from "./http/project-http-routes.js";
import { registerSystemHttpRoutes } from "./http/system-http-routes.js";
import { registerToolHttpRoutes } from "./http/tool-http-routes.js";
import { registerWorkerHttpRoutes } from "./http/worker-http-routes.js";
import type { ControlPlaneServices } from "./services.js";

interface RegisterControlPlaneHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly config: ControlPlaneConfig;
  readonly services: ControlPlaneServices;
}

export function registerControlPlaneHttpRoutes({ app, config, services }: RegisterControlPlaneHttpRoutesInput): void {
  registerDevConsoleHttpRoutes({ app });
  registerSystemHttpRoutes({ app, config, services });
  registerModelHttpRoutes({ app, services });
  registerProductIntegrationHttpRoutes({ app, services });
  registerProjectHttpRoutes({ app, services });
  registerAgentPackageHttpRoutes({ app, services });
  registerToolHttpRoutes({ app, services });
  registerAgentSessionHttpRoutes({ app, services });
  registerActiveTaskHttpRoutes({ app, services });
  registerAttentionHttpRoutes({ app, services });
  registerGovernedEvidenceHttpRoutes({ app, services });
  registerAgentRunHttpRoutes({ app, config, services });
  registerGovernanceHttpRoutes({ app, services });
  registerWorkerHttpRoutes({ app, config, services });
  registerExplainHttpRoutes({ app, services });
}
