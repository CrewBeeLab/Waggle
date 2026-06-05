import type { CreateProjectRequest, PatchProjectRequest, ProjectExternalRef, ProjectPolicy, ProjectRecord } from "@crewbeelab/waggle-protocol";
import { defaultProjectPolicy } from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";

export interface ProjectServiceOptions {
  readonly repositories: WaggleRepositories;
  readonly idFactory?: () => string;
  readonly clock?: () => string;
}

export interface ProjectServiceCreateResult {
  readonly project: ProjectRecord;
  readonly status: "created" | "updated";
}

export class ProjectService {
  readonly #repositories: WaggleRepositories;
  readonly #idFactory: () => string;
  readonly #clock: () => string;

  constructor(options: ProjectServiceOptions) {
    this.#repositories = options.repositories;
    this.#idFactory = options.idFactory ?? (() => `prj_${Date.now().toString(36)}`);
    this.#clock = options.clock ?? (() => new Date().toISOString());
  }

  async create(input: CreateProjectRequest): Promise<ProjectServiceCreateResult> {
    const now = this.#clock();
    const external = resolveProjectExternal(input);
    const source = resolveProjectSource(input);
    const project: ProjectRecord = {
      id: this.#idFactory(),
      displayName: input.displayName,
      kind: input.kind ?? "generic_project",
      status: "active",
      ...(external === undefined ? {} : { external }),
      ...(source === undefined ? {} : { source }),
      policy: mergeProjectPolicy(input.policy),
      createdAt: now,
      updatedAt: now
    };
    const result = await this.#repositories.projects.create(project);
    return { project, status: result.status === "created" ? "created" : "updated" };
  }

  async upsert(input: CreateProjectRequest): Promise<ProjectServiceCreateResult> {
    const existing = await this.findByExternalRef(input);
    if (existing !== undefined) {
      const now = this.#clock();
      const external = resolveProjectExternal(input);
      const source = resolveProjectSource(input);
      const updated: ProjectRecord = {
        ...existing,
        displayName: input.displayName,
        kind: input.kind ?? existing.kind,
        ...(external === undefined ? {} : { external }),
        ...(source === undefined ? {} : { source }),
        policy: mergeProjectPolicy({ ...existing.policy, ...(input.policy ?? {}) }),
        updatedAt: now
      };
      await this.#repositories.projects.upsert(updated);
      return { project: updated, status: "updated" };
    }
    return this.create(input);
  }

  async findByExternalRef(input: Pick<CreateProjectRequest, "external" | "externalRef">): Promise<ProjectRecord | undefined> {
    const external = resolveProjectExternal(input);
    if (external === undefined) return undefined;
    const projects = await this.#repositories.projects.list();
    return projects.find((project) => project.external !== undefined && project.external.provider === external.provider && project.external.externalRef === external.externalRef);
  }

  async get(projectId: string): Promise<ProjectRecord | undefined> {
    return this.#repositories.projects.get(projectId);
  }

  async list(): Promise<readonly ProjectRecord[]> {
    return this.#repositories.projects.list();
  }

  async patch(projectId: string, patch: PatchProjectRequest): Promise<ProjectRecord | undefined> {
    const current = await this.#repositories.projects.get(projectId);
    if (current === undefined) return undefined;
    const external = resolveProjectExternal(patch);
    const updated: ProjectRecord = {
      ...current,
      ...(patch.displayName === undefined ? {} : { displayName: patch.displayName }),
      ...(patch.status === undefined ? {} : { status: patch.status }),
      ...(external === undefined ? {} : { external }),
      ...(patch.policy === undefined ? {} : { policy: mergeProjectPolicy({ ...current.policy, ...patch.policy }) }),
      updatedAt: this.#clock()
    };
    await this.#repositories.projects.upsert(updated);
    return updated;
  }

  async archive(projectId: string): Promise<ProjectRecord | undefined> {
    return this.patch(projectId, { status: "archived" });
  }

  async save(project: ProjectRecord): Promise<ProjectRecord> {
    await this.#repositories.projects.upsert(project);
    return project;
  }

}

function resolveProjectExternal(input: Pick<CreateProjectRequest, "external" | "externalRef"> | Pick<PatchProjectRequest, "external" | "externalRef">): ProjectExternalRef | undefined {
  const externalRef = input.external?.externalRef ?? input.externalRef;
  const provider = input.external?.provider;
  if (externalRef === undefined || externalRef.length === 0 || provider === undefined || provider.length === 0) return undefined;
  return {
    provider,
    ...(input.external?.tenantRef === undefined ? {} : { tenantRef: input.external.tenantRef }),
    ...(input.external?.projectRef === undefined ? {} : { projectRef: input.external.projectRef }),
    externalRef
  };
}

function resolveProjectSource(input: CreateProjectRequest) {
  return input.source ?? input.workspace?.source;
}

export function mergeProjectPolicy(input: Partial<ProjectPolicy> | undefined): ProjectPolicy {
  if (input === undefined) return defaultProjectPolicy;
  const policy: ProjectPolicy = {
    ...defaultProjectPolicy,
    ...input,
    confirmation: {
      ...defaultProjectPolicy.confirmation,
      ...(input.confirmation ?? {})
    },
    capabilities: {
      ...defaultProjectPolicy.capabilities,
      ...(input.capabilities ?? {})
    }
  };
  return input.retention === undefined ? policy : { ...policy, retention: input.retention };
}
