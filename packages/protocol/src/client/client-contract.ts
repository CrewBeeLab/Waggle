import type { ChangeProposal } from "../proposal.js";
import type { JsonObject } from "../json.js";
import type { CreateProjectRequest, CreateProjectRunRequest, ProjectRecord, UpsertProjectRequest } from "../project.js";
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

export interface ProjectResponse {
  readonly project: ProjectRecord;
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

export interface ClientCompatibilityResponse {
  readonly waggleVersion: string;
  readonly apiVersion: string;
  readonly protocolVersion: string;
  readonly protocolSha?: string;
  readonly recommendedSdk: string;
  readonly supportedSdkRanges?: readonly string[];
  readonly status?: "compatible" | "incompatible" | "unknown";
}

export interface CreateSessionResponse {
  readonly sessionId: string;
  readonly status: "active" | "idle" | "closed" | "archived";
}

export interface RunEventListResponse {
  readonly events: readonly JsonObject[];
}

export interface ExplainResponse {
  readonly explanation: JsonObject;
}

export interface WaggleClient {
  getHealth(): Promise<JsonObject>;
  getCompatibility(): Promise<ClientCompatibilityResponse>;
  getProtocolArtifacts(): Promise<JsonObject>;
  getProtocolSchema(schemaName: string): Promise<JsonObject>;
  createProductIntegration(input: JsonObject): Promise<JsonObject>;
  getProductIntegration(productId: string): Promise<JsonObject>;
  verifyProductIntegration(productId: string): Promise<JsonObject>;
  disableProductIntegration(productId: string): Promise<JsonObject>;
  createProject(input: CreateProjectRequest): Promise<ProjectResponse>;
  upsertProject(input: UpsertProjectRequest): Promise<ProjectResponse>;
  getProject(projectId: string): Promise<ProjectResponse>;
  createAgentPackage(input: JsonObject): Promise<JsonObject>;
  getAgentPackage(packageId: string): Promise<JsonObject>;
  createAgentPackageVersion(packageId: string, input: JsonObject): Promise<JsonObject>;
  validateAgentPackageVersion(packageId: string, version: string): Promise<JsonObject>;
  releaseAgentPackageVersion(packageId: string, version: string, input: JsonObject): Promise<JsonObject>;
  createRun(request: RunRequest): Promise<CreateRunResponse>;
  createProjectRun(projectId: string, request: CreateProjectRunRequest): Promise<CreateRunResponse>;
  createRunForProjectRef(request: CreateProjectRunRequest): Promise<CreateRunResponse>;
  getRun(runId: string): Promise<JsonObject>;
  cancelRun(runId: string): Promise<JsonObject>;
  listRunEvents(runId: string): Promise<RunEventListResponse>;
  getRunTrace(runId: string): Promise<JsonObject>;
  getRunAudit(runId: string): Promise<JsonObject>;
  getRunPermissionBoundary(runId: string): Promise<JsonObject>;
  confirmRun(runId: string, input: JsonObject): Promise<JsonObject>;
  createSession(input: JsonObject): Promise<CreateSessionResponse>;
  getSession(sessionId: string): Promise<JsonObject>;
  getSessionWorld(sessionId: string): Promise<JsonObject>;
  listAgentPackages(): Promise<AgentPackageListResponse>;
  listTools(): Promise<ToolListResponse>;
  getTool(toolName: string): Promise<ToolDefinition>;
  validateTool(input: JsonObject): Promise<JsonObject>;
  explainPermission(input: JsonObject): Promise<ExplainResponse>;
  proposeMemoryWrite(input: JsonObject): Promise<MemoryProposalResponse>;
}
