import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const openApiPluginPlan: ControlPlanePluginPlan = {
  id: "openapi",
  purpose: "Reserve OpenAPI generation from SDK JSON Schema and route contracts.",
  registers: ["packages/protocol/src/json-schema", "Control Plane route metadata"],
  guards: ["external APIs are schema described", "OpenAPI follows SDK contracts"],
  implementationStatus: "contract_skeleton"
};
