export type {
  WaggleClient,
  WaggleClientMethod,
  WaggleClientRequest,
  WaggleClientTransport,
  CreateRunResponse,
  AgentPackageListResponse,
  MemoryProposalResponse,
  ToolListResponse
} from "./client-contract.js";

import type { JsonObject } from "../json.js";
import type { RunRequest } from "../run.js";
import type { AgentPackageListResponse, WaggleClient, WaggleClientTransport, CreateRunResponse, MemoryProposalResponse, ToolListResponse } from "./client-contract.js";

export function createWaggleClient(transport: WaggleClientTransport): WaggleClient {
  return {
    createRun(request: RunRequest): Promise<CreateRunResponse> {
      return transport.request<CreateRunResponse>({ method: "POST", path: `/waggle/v1/sessions/${request.sessionId}/runs`, body: request });
    },
    getRun(runId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/runs/${runId}` });
    },
    listAgentPackages(): Promise<AgentPackageListResponse> {
      return transport.request<AgentPackageListResponse>({ method: "GET", path: "/waggle/v1/packages" });
    },
    listTools(): Promise<ToolListResponse> {
      return transport.request<ToolListResponse>({ method: "GET", path: "/waggle/v1/tools" });
    },
    proposeMemoryWrite(input: JsonObject): Promise<MemoryProposalResponse> {
      return transport.request<MemoryProposalResponse>({ method: "POST", path: "/waggle/v1/memory/propose-write", body: input });
    }
  };
}
