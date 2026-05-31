import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const schemaPluginPlan: ControlPlanePluginPlan = {
  id: "schema_registry",
  purpose: "Register SDK JSON Schema contracts and reserve the Zod runtime validation seam.",
  registers: ["packages/protocol/src/schemas", "packages/protocol/src/json-schema"],
  guards: ["external JSON must be validated before core logic", "schema IDs are versioned"],
  implementationStatus: "contract_skeleton"
};
