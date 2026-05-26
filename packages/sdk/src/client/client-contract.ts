import type { ChangeProposal } from "../proposal.js";
import type { JsonObject } from "../json.js";
import type { RunRequest, RunStatus } from "../run.js";
import type { ToolDefinition } from "../tool.js";

export type WaggleClientMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface WaggleClientRequest {
  readonly method: WaggleClientMethod;
  readonly path: string;
  readonly body?: unknown;
}

export interface WaggleClientTransport {
  request<TResponse>(request: WaggleClientRequest): Promise<TResponse>;
}

export interface CreateRunResponse {
  readonly runId: string;
  readonly status: RunStatus;
}

export interface AgentPackageListResponse {
  readonly agentPackages: readonly JsonObject[];
}

export interface ToolListResponse {
  readonly tools: readonly ToolDefinition[];
}

export interface MemoryProposalResponse {
  readonly proposalId: string;
  readonly status: ChangeProposal["status"];
}

export interface WaggleClient {
  createRun(request: RunRequest): Promise<CreateRunResponse>;
  getRun(runId: string): Promise<JsonObject>;
  listAgentPackages(): Promise<AgentPackageListResponse>;
  listTools(): Promise<ToolListResponse>;
  proposeMemoryWrite(input: JsonObject): Promise<MemoryProposalResponse>;
}
