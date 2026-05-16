export type { ControlPlanePluginPlan } from "./plugin-contract.js";
export { authPluginPlan } from "./auth-plugin.js";
export { dbPluginPlan } from "./db-plugin.js";
export { errorPluginPlan } from "./error-plugin.js";
export { openApiPluginPlan } from "./openapi-plugin.js";
export { otelPluginPlan } from "./otel-plugin.js";
export { redisPluginPlan } from "./redis-plugin.js";
export { runtimeAdapterPluginPlan } from "./runtime-adapter-plugin.js";
export { schemaPluginPlan } from "./schema-plugin.js";
export { securityPolicyPluginPlan } from "./security-policy-plugin.js";

import { authPluginPlan } from "./auth-plugin.js";
import { dbPluginPlan } from "./db-plugin.js";
import { errorPluginPlan } from "./error-plugin.js";
import { openApiPluginPlan } from "./openapi-plugin.js";
import { otelPluginPlan } from "./otel-plugin.js";
import { redisPluginPlan } from "./redis-plugin.js";
import { runtimeAdapterPluginPlan } from "./runtime-adapter-plugin.js";
import { schemaPluginPlan } from "./schema-plugin.js";
import { securityPolicyPluginPlan } from "./security-policy-plugin.js";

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
