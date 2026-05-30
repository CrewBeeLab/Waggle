import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const dbPluginPlan: ControlPlanePluginPlan = {
  id: "db",
  purpose: "Reserve PostgreSQL repository wiring for runs, trace, audit, memory, package, proposal, and release records.",
  registers: ["Repository interfaces", "PostgreSQL client seam"],
  guards: ["repositories are injected into handlers", "sandbox runner never receives direct database access"],
  implementationStatus: "contract_skeleton"
};
