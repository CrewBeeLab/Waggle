export const runEvents = [
  "run.created",
  "run.session_resolved",
  "run.package_loaded",
  "run.permission_boundary_compiled",
  "run.context_packed",
  "run.worker_scheduled",
  "run.started",
  "run.waiting_for_confirmation",
  "run.succeeded",
  "run.failed",
  "run.cancelled",
  "run.expired"
] as const;
export const messageEvents = ["message.delta", "message.completed"] as const;
export const toolEvents = ["tool.call.started", "tool.call.completed", "tool.call.failed", "tool.call.denied", "permission.decision.recorded", "artifact.created"] as const;
export const permissionEvents = ["permission.decision.recorded"] as const;
export const memoryEvents = ["memory.recall.started", "memory.recall.completed", "memory.write.proposed", "memory.write.approved", "memory.write.denied"] as const;
export const packageEvents = ["package.loaded", "package.version.released", "package.version.rolled_back", "proposal.created", "proposal.approved", "proposal.rejected"] as const;
export const sandboxEvents = ["sandbox.created", "sandbox.started", "sandbox.completed", "sandbox.failed", "sandbox.destroyed"] as const;
export const modelEvents = ["model.call.started", "model.call.completed", "model.call.failed"] as const;
export const proposalLifecycleEvents = ["proposal.created", "proposal.approved", "proposal.rejected"] as const;
export const proposalEvents = proposalLifecycleEvents;
export const releaseEvents = ["release.created", "release.rolled_back"] as const;

export interface EventEnvelope<TPayload = unknown> {
  readonly id: string;
  readonly runId?: string;
  readonly type: string;
  readonly sequence?: number;
  readonly actor: "system" | "runtime" | "agent" | "tool" | "permission_guard" | "model" | "product" | "admin";
  readonly payload: TPayload;
  readonly createdAt: string;
  readonly redactionLevel: "none" | "partial" | "full";
}

export * from "./durable-callbacks.js";
