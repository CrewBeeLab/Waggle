export type {
  WaggleClient,
  WaggleClientMethod,
  WaggleClientRequest,
  WaggleClientTransport,
  CreateRunResponse,
  ClientCompatibilityResponse,
  CreateSessionResponse,
  ExplainResponse,
  ProjectResponse,
  AgentPackageListResponse,
  MemoryProposalResponse,
  RunEventListResponse,
  ToolListResponse
} from "./client-contract.js";

import type { JsonObject } from "../json.js";
import type { ListProjectsRequest } from "../project.js";
import type { RunRequest } from "../run.js";
import type { ToolDefinition } from "../tool.js";
import type {
  AgentPackageListResponse,
  ClientCompatibilityResponse,
  CreateRunResponse,
  CreateSessionResponse,
  ExplainResponse,
  MemoryProposalResponse,
  ProjectResponse,
  RunEventListResponse,
  ToolListResponse,
  WaggleClient,
  WaggleClientTransport
} from "./client-contract.js";

export function createWaggleClient(transport: WaggleClientTransport): WaggleClient {
  return {
    getHealth(): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: "/waggle/v1/health" });
    },
    getCompatibility(): Promise<ClientCompatibilityResponse> {
      return transport.request<ClientCompatibilityResponse>({ method: "GET", path: "/waggle/v1/compatibility" });
    },
    getProtocolArtifacts(): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: "/waggle/v1/protocol" });
    },
    getProtocolSchema(schemaName: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/schemas/${schemaName}.json` });
    },
    createProductIntegration(input: JsonObject): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: "/waggle/v1/product-integrations", body: input });
    },
    getProductIntegration(productId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/product-integrations/${productId}` });
    },
    verifyProductIntegration(productId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: `/waggle/v1/product-integrations/${productId}/verify` });
    },
    disableProductIntegration(productId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: `/waggle/v1/product-integrations/${productId}/disable` });
    },
    listProjects(input?: ListProjectsRequest) {
      return transport.request({ method: "GET", path: `/waggle/v1/projects${projectListQuery(input)}` });
    },
    createProject(input): Promise<ProjectResponse> {
      return transport.request<ProjectResponse>({ method: "POST", path: "/waggle/v1/projects", body: input });
    },
    getProject(projectId: string): Promise<ProjectResponse> {
      return transport.request<ProjectResponse>({ method: "GET", path: `/waggle/v1/projects/${projectId}` });
    },
    createAgentPackage(input: JsonObject): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: "/waggle/v1/packages", body: input });
    },
    getAgentPackage(packageId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/packages/${packageId}` });
    },
    createAgentPackageVersion(packageId: string, input: JsonObject): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: `/waggle/v1/packages/${packageId}/versions`, body: input });
    },
    validateAgentPackageVersion(packageId: string, version: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: `/waggle/v1/packages/${packageId}/versions/${version}/validate` });
    },
    releaseAgentPackageVersion(packageId: string, version: string, input: JsonObject): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: `/waggle/v1/packages/${packageId}/versions/${version}/release`, body: input });
    },
    createRun(request: RunRequest): Promise<CreateRunResponse> {
      return transport.request<CreateRunResponse>({ method: "POST", path: "/waggle/v1/runs", body: request });
    },
    createProjectRun(projectId, request): Promise<CreateRunResponse> {
      return transport.request<CreateRunResponse>({ method: "POST", path: `/waggle/v1/projects/${projectId}/runs`, body: request });
    },
    getRun(runId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/runs/${runId}` });
    },
    cancelRun(runId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: `/waggle/v1/runs/${runId}/cancel` });
    },
    listRunEvents(runId: string): Promise<RunEventListResponse> {
      return transport.request<RunEventListResponse>({ method: "GET", path: `/waggle/v1/runs/${runId}/events` });
    },
    getRunTrace(runId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/runs/${runId}/trace` });
    },
    getRunAudit(runId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/runs/${runId}/audit` });
    },
    getRunPermissionBoundary(runId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/runs/${runId}/run-permission-boundary` });
    },
    confirmRun(runId: string, input: JsonObject): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: `/waggle/v1/runs/${runId}/confirm`, body: input });
    },
    createSession(input: JsonObject): Promise<CreateSessionResponse> {
      return transport.request<CreateSessionResponse>({ method: "POST", path: "/waggle/v1/sessions", body: input });
    },
    getSession(sessionId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/sessions/${sessionId}` });
    },
    getSessionWorld(sessionId: string): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "GET", path: `/waggle/v1/sessions/${sessionId}/session-world` });
    },
    listAgentPackages(): Promise<AgentPackageListResponse> {
      return transport.request<AgentPackageListResponse>({ method: "GET", path: "/waggle/v1/packages" });
    },
    listTools(): Promise<ToolListResponse> {
      return transport.request<ToolListResponse>({ method: "GET", path: "/waggle/v1/tools" });
    },
    getTool(toolName: string): Promise<ToolDefinition> {
      return transport.request<ToolDefinition>({ method: "GET", path: `/waggle/v1/tools/${toolName}` });
    },
    validateTool(input: JsonObject): Promise<JsonObject> {
      return transport.request<JsonObject>({ method: "POST", path: "/waggle/v1/tools/validate", body: input });
    },
    explainPermission(input: JsonObject): Promise<ExplainResponse> {
      return transport.request<ExplainResponse>({ method: "POST", path: "/waggle/v1/tools/explain-permission", body: input });
    },
    proposeMemoryWrite(input: JsonObject): Promise<MemoryProposalResponse> {
      return transport.request<MemoryProposalResponse>({ method: "POST", path: "/waggle/v1/memory/propose-write", body: input });
    }
  };
}

function projectListQuery(input: ListProjectsRequest | undefined): string {
  if (input?.source === undefined) return "";
  const params = new URLSearchParams();
  params.set("sourceType", input.source.type);
  if (input.source.type === "local_fs") params.set("rootPath", input.source.rootPath);
  if (input.source.type === "object_store" || input.source.type === "product_api") params.set("rootUri", input.source.rootUri);
  const query = params.toString();
  return query.length === 0 ? "" : `?${query}`;
}
