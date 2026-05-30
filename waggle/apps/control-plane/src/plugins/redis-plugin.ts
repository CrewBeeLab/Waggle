import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const redisPluginPlan: ControlPlanePluginPlan = {
  id: "redis",
  purpose: "Reserve Redis wiring for queues, session memory, run state cache, and rate limits.",
  registers: ["run queue seam", "session memory cache seam", "rate limit store seam"],
  guards: ["sandbox runner never receives direct Redis access", "session memory uses scoped TTL"],
  implementationStatus: "contract_skeleton"
};
