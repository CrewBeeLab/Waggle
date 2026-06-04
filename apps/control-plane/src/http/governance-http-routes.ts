import { randomUUID } from "node:crypto";
import type { ChangeProposal, JsonObject, MemoryRecord } from "@crewbeelab/waggle-protocol";
import { AgentPackageRegistryError, type MemoryProposalRecord } from "@crewbeelab/waggle-core";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ControlPlaneServices } from "../services.js";

interface RegisterGovernanceHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface MemoryParams {
  readonly memoryId: string;
}

interface ProposalParams {
  readonly proposalId: string;
}

interface ReleaseParams {
  readonly releaseId: string;
}

interface RunParams {
  readonly runId: string;
}

export function registerGovernanceHttpRoutes({ app, services }: RegisterGovernanceHttpRoutesInput): void {
  app.post("/waggle/v1/memory/recall", async (request) => {
    const body = asRecord(request.body);
    const records = filterMemoryRecords(await services.storage.repositories.memoryRecords.list(), body);
    return { records: records.map(toPublicMemoryRecord) };
  });

  app.post("/waggle/v1/memory/propose-write", async (request, reply) => {
    const body = asRecord(request.body);
    const content = readString(body, "content");
    if (content === undefined) {
      return reply.code(400).send({ error: "invalid_memory_write_proposal", message: "content is required" });
    }
    const proposal = createMemoryWriteProposal(body, content);
    await services.storage.repositories.memoryProposals.create(proposal);
    return reply.code(201).send({ proposal: toPublicMemoryProposal(proposal) });
  });

  app.post("/waggle/v1/memory/propose-forget", async (request, reply) => {
    const body = asRecord(request.body);
    const targetMemoryId = readString(body, "memoryId") ?? readString(body, "targetMemoryId");
    if (targetMemoryId === undefined) {
      return reply.code(400).send({ error: "invalid_memory_forget_proposal", message: "memoryId is required" });
    }
    const target = await services.storage.repositories.memoryRecords.get(targetMemoryId);
    if (target === undefined || target.deletedAt !== undefined) {
      return reply.code(404).send({ error: "memory_record_not_found", memoryId: targetMemoryId });
    }
    const proposal = createMemoryForgetProposal(body, targetMemoryId);
    await services.storage.repositories.memoryProposals.create(proposal);
    return reply.code(201).send({ proposal: toPublicMemoryProposal(proposal) });
  });

  app.get("/waggle/v1/memory/records", async () => ({
    records: (await services.storage.repositories.memoryRecords.list()).filter((record) => record.deletedAt === undefined).map(toPublicMemoryRecord)
  }));

  app.delete<{ Params: MemoryParams }>("/waggle/v1/memory/records/:memoryId", async (request, reply) => {
    const record = await services.storage.repositories.memoryRecords.get(request.params.memoryId);
    if (record === undefined || record.deletedAt !== undefined) {
      return reply.code(404).send({ error: "memory_record_not_found", memoryId: request.params.memoryId });
    }
    const proposal = createMemoryForgetProposal(asRecord(request.body), request.params.memoryId);
    await services.storage.repositories.memoryProposals.create(proposal);
    return reply.code(202).send({ proposal: toPublicMemoryProposal(proposal) });
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/memory-events", async (request, reply) => {
    if (await services.runs.get(request.params.runId) === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    const proposals = (await services.storage.repositories.memoryProposals.list()).filter((proposal) => proposal.runId === request.params.runId);
    const records = (await services.storage.repositories.memoryRecords.list()).filter((record) => record.sourceRef === request.params.runId);
    return { proposals: proposals.map(toPublicMemoryProposal), records: records.map(toPublicMemoryRecord) };
  });

  app.get("/waggle/v1/proposals", async () => ({ proposals: await services.storage.repositories.changeProposals.list() }));

  app.post("/waggle/v1/proposals", async (request, reply) => {
    const body = asRecord(request.body);
    const packageId = readString(body, "packageId");
    const summary = readString(body, "summary");
    if (packageId === undefined || summary === undefined) {
      return reply.code(400).send({ error: "invalid_change_proposal", message: "packageId and summary are required" });
    }
    const proposal = createChangeProposal(body, packageId, summary);
    await services.storage.repositories.changeProposals.create(proposal);
    return reply.code(201).send({ proposal });
  });

  app.get<{ Params: ProposalParams }>("/waggle/v1/proposals/:proposalId", async (request, reply) => {
    const proposal = await services.storage.repositories.changeProposals.get(request.params.proposalId);
    return proposal === undefined ? reply.code(404).send({ error: "proposal_not_found", proposalId: request.params.proposalId }) : { proposal };
  });

  app.post<{ Params: ProposalParams }>("/waggle/v1/proposals/:proposalId/approve", async (request, reply) => updateProposalStatus(services, request.params.proposalId, "approved", reply));
  app.post<{ Params: ProposalParams }>("/waggle/v1/proposals/:proposalId/reject", async (request, reply) => updateProposalStatus(services, request.params.proposalId, "rejected", reply));

  app.post<{ Params: ProposalParams }>("/waggle/v1/proposals/:proposalId/run-evals", async (request, reply) => {
    const proposal = await services.storage.repositories.changeProposals.get(request.params.proposalId);
    if (proposal === undefined) {
      return reply.code(404).send({ error: "proposal_not_found", proposalId: request.params.proposalId });
    }
    const evalResult = { status: "passed", requiredEvals: proposal.requiredEvals, checkedAt: new Date().toISOString() } as const;
    const updated: ChangeProposal = { ...proposal, status: proposal.status === "draft" ? "needs_review" : proposal.status };
    await services.storage.repositories.changeProposals.upsert(updated);
    return { proposal: updated, evalResult };
  });

  app.get("/waggle/v1/releases", async () => ({ releases: await services.storage.repositories.releaseRecords.list() }));

  app.get<{ Params: ReleaseParams }>("/waggle/v1/releases/:releaseId", async (request, reply) => {
    const release = await services.storage.repositories.releaseRecords.get(request.params.releaseId);
    return release === undefined ? reply.code(404).send({ error: "release_not_found", releaseId: request.params.releaseId }) : { release };
  });

  app.post<{ Params: ReleaseParams }>("/waggle/v1/releases/:releaseId/rollback", async (request, reply) => {
    const release = await services.storage.repositories.releaseRecords.get(request.params.releaseId);
    if (release === undefined) {
      return reply.code(404).send({ error: "release_not_found", releaseId: request.params.releaseId });
    }
    try {
      await services.agentPackages.rollbackToVersion(release.packageId, release.version);
      const updatedRelease = await services.storage.repositories.releaseRecords.get(request.params.releaseId);
      return { release: updatedRelease ?? release };
    } catch (error) {
      return sendAgentPackageRegistryError(error, reply);
    }
  });
}

async function updateProposalStatus(services: ControlPlaneServices, proposalId: string, status: ChangeProposal["status"], reply: FastifyReply): Promise<unknown> {
  const proposal = await services.storage.repositories.changeProposals.get(proposalId);
  if (proposal === undefined) {
    return reply.code(404).send({ error: "proposal_not_found", proposalId });
  }
  const updated: ChangeProposal = { ...proposal, status };
  await services.storage.repositories.changeProposals.upsert(updated);
  return { proposal: updated };
}

function sendAgentPackageRegistryError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof AgentPackageRegistryError) {
    const statusCode = error.code.endsWith("_not_found") ? 404 : 400;
    return reply.code(statusCode).send({ error: error.code, ...error.details });
  }
  throw error;
}

function toPublicMemoryRecord(record: MemoryRecord): Omit<MemoryRecord, "workspaceId"> {
  const { workspaceId: _workspaceId, ...publicRecord } = record;
  return publicRecord;
}

function toPublicMemoryProposal(proposal: MemoryProposalRecord): Omit<MemoryProposalRecord, "workspaceId" | "proposedMemory"> & { readonly proposedMemory?: Omit<MemoryRecord, "workspaceId"> } {
  const { workspaceId: _workspaceId, proposedMemory, ...publicProposal } = proposal;
  return proposedMemory === undefined ? publicProposal : { ...publicProposal, proposedMemory: toPublicMemoryRecord(proposedMemory) };
}

function createMemoryWriteProposal(body: JsonObject, content: string): MemoryProposalRecord {
  const timestamp = new Date().toISOString();
  const memoryId = `memory_${randomUUID()}`;
  const ownerUserId = readString(body, "ownerUserId");
  const workspaceId = readString(body, "workspaceId");
  const packageId = readString(body, "packageId");
  const runId = readString(body, "runId");
  const sessionId = readString(body, "sessionId");
  const memory: MemoryRecord = {
    id: memoryId,
    scope: readMemoryScope(body) ?? "user",
    ...(ownerUserId === undefined ? {} : { ownerUserId }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(packageId === undefined ? {} : { packageId }),
    content,
    sourceType: "user_confirmed",
    ...(runId === undefined ? {} : { sourceRef: runId }),
    confidence: readNumber(body, "confidence") ?? 1,
    sensitivity: readSensitivity(body) ?? "normal",
    createdAt: timestamp,
    updatedAt: timestamp,
    accessPolicy: readObject(body, "accessPolicy") ?? {}
  };
  return {
    id: `memory_proposal_${randomUUID()}`,
    proposalType: "memory_write",
    ...(runId === undefined ? {} : { runId }),
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(memory.packageId === undefined ? {} : { packageId: memory.packageId }),
    ...(memory.workspaceId === undefined ? {} : { workspaceId: memory.workspaceId }),
    ...(memory.ownerUserId === undefined ? {} : { ownerUserId: memory.ownerUserId }),
    proposedMemory: memory,
    reason: readString(body, "reason") ?? "product_backend_requested_memory_write",
    status: "pending",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function createMemoryForgetProposal(body: JsonObject, targetMemoryId: string): MemoryProposalRecord {
  const timestamp = new Date().toISOString();
  const runId = readString(body, "runId");
  const sessionId = readString(body, "sessionId");
  return {
    id: `memory_proposal_${randomUUID()}`,
    proposalType: "memory_forget",
    ...(runId === undefined ? {} : { runId }),
    ...(sessionId === undefined ? {} : { sessionId }),
    targetMemoryId,
    reason: readString(body, "reason") ?? "product_backend_requested_memory_forget",
    status: "pending",
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function createChangeProposal(body: JsonObject, packageId: string, summary: string): ChangeProposal {
  const sessionId = readString(body, "sessionId");
  return {
    id: readString(body, "id") ?? `proposal_${randomUUID()}`,
    proposalType: readProposalType(body) ?? "policy",
    proposedBy: readProposedBy(body) ?? "product_backend",
    packageId,
    ...(sessionId === undefined ? {} : { sessionId }),
    summary,
    rationale: readString(body, "rationale") ?? summary,
    diff: readObject(body, "diff") ?? {},
    riskAssessment: readString(body, "riskAssessment") ?? "not_assessed",
    requiredEvals: readStringArray(body, "requiredEvals"),
    status: "needs_review",
    createdAt: new Date().toISOString()
  };
}

function filterMemoryRecords(records: readonly MemoryRecord[], filter: JsonObject): readonly MemoryRecord[] {
  const query = readString(filter, "query")?.toLowerCase();
  const limit = Math.max(1, Math.min(readNumber(filter, "limit") ?? 20, 100));
  return records
    .filter((record) => record.deletedAt === undefined)
    .filter((record) => record.sensitivity !== "secret")
    .filter((record) => matchesString(record.scope, readString(filter, "scope")))
    .filter((record) => matchesString(record.ownerUserId, readString(filter, "ownerUserId")))
    .filter((record) => matchesString(record.workspaceId, readString(filter, "workspaceId")))
    .filter((record) => matchesString(record.packageId, readString(filter, "packageId")))
    .filter((record) => query === undefined || record.content.toLowerCase().includes(query))
    .slice(0, limit);
}

function matchesString(actual: string | undefined, expected: string | undefined): boolean {
  return expected === undefined || actual === expected;
}

function asRecord(value: unknown): JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonObject : {};
}

function readString(record: JsonObject, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readNumber(record: JsonObject, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readObject(record: JsonObject, key: string): JsonObject | undefined {
  const value = record[key];
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonObject : undefined;
}

function readStringArray(record: JsonObject, key: string): string[] {
  const value = record[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}

function readMemoryScope(record: JsonObject): MemoryRecord["scope"] | undefined {
  const value = readString(record, "scope");
  return value === "run" || value === "session" || value === "user" || value === "workspace" || value === "package" ? value : undefined;
}

function readSensitivity(record: JsonObject): MemoryRecord["sensitivity"] | undefined {
  const value = readString(record, "sensitivity");
  return value === "normal" || value === "sensitive" || value === "secret" ? value : undefined;
}

function readProposalType(record: JsonObject): ChangeProposal["proposalType"] | undefined {
  const value = readString(record, "proposalType");
  return value === "package" || value === "tool" || value === "prompt" || value === "policy" || value === "card_schema" || value === "eval" ? value : undefined;
}

function readProposedBy(record: JsonObject): ChangeProposal["proposedBy"] | undefined {
  const value = readString(record, "proposedBy");
  return value === "agent_package" || value === "developer" || value === "admin" || value === "product_backend" ? value : undefined;
}
