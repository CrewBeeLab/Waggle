export type PiAdapterImplementationStatus = "contract_skeleton";

export type PiRuntimeAdapterId = "pi-core" | "pi-coding-sdk";

export type PiCoreApiSurface = "Agent" | "agentLoop" | "agentLoopContinue";

export type PiToolExecutionMode = "sequential" | "parallel";

export const piRuntimeV02Invariants = [
  "PI is execution substrate; BeeLoop is control plane",
  "production default adapter is pi-core",
  "debug and playground adapter is pi-coding-sdk",
  "BeeLoop owns messages, context, tools, events, memory, trace, retry, resume, and sandbox",
  "RuntimeToolExecutor is the authoritative tool permission boundary",
  "RuntimeEventSink is the trace and callback persistence boundary",
  "runtime-pi is the only workspace package allowed to import PI packages in real implementation",
  "current implementation is a contract skeleton and does not invoke PI packages"
] as const;
