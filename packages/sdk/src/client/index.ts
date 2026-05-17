export type {
  BeeLoopClient,
  BeeLoopClientMethod,
  BeeLoopClientRequest,
  BeeLoopClientTransport,
  CreateRunResponse,
  AgentPackageListResponse,
  MemoryProposalResponse,
  PackageListResponse,
  ToolListResponse
} from "./client-contract.js";

import type { JsonObject } from "../json.js";
import type { RunRequest } from "../run.js";
import type { AgentPackageListResponse, BeeLoopClient, BeeLoopClientTransport, CreateRunResponse, MemoryProposalResponse, ToolListResponse } from "./client-contract.js";

export function createBeeLoopClient(transport: BeeLoopClientTransport): BeeLoopClient {
  return {
    createRun(request: RunRequest): Promise<CreateRunResponse> {
      return transport.request<CreateRunResponse>({ method: "POST", path: "/beeloop/v1/runs", body: request });
    },
    getRun(runId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/beeloop/v1/runs/${runId}` });
    },
    listAgentPackages(): Promise<AgentPackageListResponse> {
      return transport.request<AgentPackageListResponse>({ method: "GET", path: "/beeloop/v1/agent-packages" });
    },
    listPackages(): Promise<AgentPackageListResponse> {
      return this.listAgentPackages();
    },
    listTools(): Promise<ToolListResponse> {
      return transport.request<ToolListResponse>({ method: "GET", path: "/beeloop/v1/tools" });
    },
    proposeMemoryWrite(input: JsonObject): Promise<MemoryProposalResponse> {
      return transport.request<MemoryProposalResponse>({ method: "POST", path: "/beeloop/v1/memory/propose-write", body: input });
    }
  };
}
