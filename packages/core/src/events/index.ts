export const runEvents = ["run.created", "run.started", "run.sandbox_started", "run.context_packed", "run.completed", "run.failed", "run.cancelled"] as const;
export const messageEvents = ["message.delta", "message.completed", "card.created"] as const;
export const toolEvents = ["tool.call.requested", "tool.call.allowed", "tool.call.denied", "tool.call.started", "tool.call.completed", "tool.call.failed"] as const;
export const memoryEvents = ["memory.recall.started", "memory.recall.completed", "memory.write.proposed", "memory.write.approved", "memory.write.denied"] as const;
export const packageEvents = ["package.loaded", "package.version.released", "package.version.rolled_back", "proposal.created", "proposal.approved", "proposal.rejected"] as const;
