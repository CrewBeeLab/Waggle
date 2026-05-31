import type { RunPermissionBoundary, RunTraceEvent } from "@crewbeelab/waggle-protocol";
import type { AuditRecord, PermissionDecisionRecord, ToolCallRecord, WaggleRepositories } from "../storage/repositories.js";
import { storageRecordToRunPermissionBoundary } from "./run-permission-boundary-repository-service.js";

export interface RunPermissionView {
  readonly runPermissionBoundary?: RunPermissionBoundary;
  readonly permissionDecisions: readonly PermissionDecisionRecord[];
}

export class RunEvidenceRepositoryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "traceEvents" | "auditRecords" | "toolCalls" | "permissionDecisions" | "runPermissionBoundaries">) {}

  async listProductRunEvents(runId: string): Promise<readonly RunTraceEvent[]> {
    const events = await this.listTraceEvents(runId);
    return events.filter((event) => event.type.startsWith("run."));
  }

  async listTraceEvents(runId: string): Promise<readonly RunTraceEvent[]> {
    const events = await this.repositories.traceEvents.list();
    return events.filter((event) => event.runId === runId).sort((left, right) => left.sequence - right.sequence);
  }

  async listAuditRecords(runId: string): Promise<readonly AuditRecord[]> {
    const records = await this.repositories.auditRecords.list();
    return records.filter((record) => record.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listToolCalls(runId: string): Promise<readonly ToolCallRecord[]> {
    const toolCalls = await this.repositories.toolCalls.list();
    return toolCalls.filter((toolCall) => toolCall.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listPermissionDecisions(runId: string): Promise<readonly PermissionDecisionRecord[]> {
    const decisions = await this.repositories.permissionDecisions.list();
    return decisions.filter((decision) => decision.runId === runId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async getPermissionView(runId: string): Promise<RunPermissionView> {
    const runPermissionBoundary = await this.getBoundaryForRun(runId);
    return {
      ...(runPermissionBoundary === undefined ? {} : { runPermissionBoundary }),
      permissionDecisions: await this.listPermissionDecisions(runId)
    };
  }

  private async getBoundaryForRun(runId: string): Promise<RunPermissionBoundary | undefined> {
    const boundaries = await this.repositories.runPermissionBoundaries.list();
    const record = boundaries.find((boundary) => boundary.runId === runId);
    return record === undefined ? undefined : storageRecordToRunPermissionBoundary(record);
  }
}
