import type { ChangeProposal } from "../proposal.js";
import type { JsonObject } from "../json.js";
import type { RunRequest, RunStatus } from "../run.js";
import type { ToolDefinition } from "../tool.js";

export type BeeLoopClientMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface BeeLoopClientRequest {
  readonly method: BeeLoopClientMethod;
  readonly path: string;
  readonly body?: unknown;
}

export interface BeeLoopClientTransport {
  request<TResponse>(request: BeeLoopClientRequest): Promise<TResponse>;
}

export interface CreateRunResponse {
  readonly runId: string;
  readonly status: RunStatus;
}

export interface AgentPackageListResponse {
  readonly agentPackages: readonly JsonObject[];
}

/** @deprecated Use AgentPackageListResponse. */
export type PackageListResponse = AgentPackageListResponse;

export interface ToolListResponse {
  readonly tools: readonly ToolDefinition[];
}

export interface MemoryProposalResponse {
  readonly proposalId: string;
  readonly status: ChangeProposal["status"];
}

export interface BeeLoopClient {
  createRun(request: RunRequest): Promise<CreateRunResponse>;
  getRun(runId: string): Promise<JsonObject>;
  listAgentPackages(): Promise<AgentPackageListResponse>;
  /** @deprecated Use listAgentPackages. */
  listPackages(): Promise<AgentPackageListResponse>;
  listTools(): Promise<ToolListResponse>;
  proposeMemoryWrite(input: JsonObject): Promise<MemoryProposalResponse>;
}
