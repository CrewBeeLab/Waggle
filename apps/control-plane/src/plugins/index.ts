export type { ControlPlanePluginPlan } from "./plugin-contract.js";
export { runtimeAdapterPluginPlan } from "./runtime-adapter-plugin.js";
export { schemaPluginPlan } from "./schema-plugin.js";
export { securityPolicyPluginPlan } from "./security-policy-plugin.js";

import { runtimeAdapterPluginPlan } from "./runtime-adapter-plugin.js";
import { schemaPluginPlan } from "./schema-plugin.js";
import { securityPolicyPluginPlan } from "./security-policy-plugin.js";

export const controlPlanePlugins = [
  securityPolicyPluginPlan,
  schemaPluginPlan,
  runtimeAdapterPluginPlan
] as const;
