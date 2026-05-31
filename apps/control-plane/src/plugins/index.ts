export type { ControlPlanePluginPlan } from "./plugin-contract.js";
import { authPluginPlan } from "./auth-plugin.js";
import { dbPluginPlan } from "./db-plugin.js";
import { errorPluginPlan } from "./error-plugin.js";
import { openApiPluginPlan } from "./openapi-plugin.js";
import { otelPluginPlan } from "./otel-plugin.js";
import { redisPluginPlan } from "./redis-plugin.js";
import { runtimeAdapterPluginPlan } from "./runtime-adapter-plugin.js";
import { schemaPluginPlan } from "./schema-plugin.js";
import { securityPolicyPluginPlan } from "./security-policy-plugin.js";

export {
  authPluginPlan,
  dbPluginPlan,
  errorPluginPlan,
  openApiPluginPlan,
  otelPluginPlan,
  redisPluginPlan,
  runtimeAdapterPluginPlan,
  schemaPluginPlan,
  securityPolicyPluginPlan
};

export const controlPlanePlugins = [
  authPluginPlan,
  dbPluginPlan,
  redisPluginPlan,
  openApiPluginPlan,
  otelPluginPlan,
  errorPluginPlan,
  securityPolicyPluginPlan,
  schemaPluginPlan,
  runtimeAdapterPluginPlan
] as const;
