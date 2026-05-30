import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const otelPluginPlan: ControlPlanePluginPlan = {
  id: "otel",
  purpose: "Reserve OpenTelemetry instrumentation for Control Plane, Runner callbacks, Tool Proxy, and Model Gateway boundaries.",
  registers: ["OpenTelemetry Collector export seam"],
  guards: ["raw model/provider secrets are never exported", "trace payloads are redacted by audience"],
  implementationStatus: "contract_skeleton"
};
