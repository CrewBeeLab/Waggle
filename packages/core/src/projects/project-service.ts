import type { CreateProjectRequest, ProjectPolicy, ProjectRecord, UpsertProjectRequest } from "@crewbeelab/waggle-protocol";
import { defaultProjectPolicy } from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";

export interface ProjectServiceOptions {
  readonly repositories: WaggleRepositories;
  readonly idFactory?: () => string;
  readonly clock?: () => string;
}

export interface ProjectServiceCreateResult {
  readonly project: ProjectRecord;
  readonly status: "created" | "updated" | "found";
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
    const project: ProjectRecord = {
      id: this.#idFactory(),
      displayName: input.displayName,
      kind: input.kind,
      status: "active",
      ...(input.external === undefined ? {} : { external: input.external }),
      ...(input.source === undefined ? {} : { source: input.source }),
      policy: mergeProjectPolicy(input.policy),
      createdAt: now,
      updatedAt: now
    };
    const result = await this.#repositories.projects.create(project);
    return { project, status: result.status === "created" ? "created" : "updated" };
  }

  async upsertByExternalRef(input: UpsertProjectRequest): Promise<ProjectServiceCreateResult> {
    const existing = await this.findByExternalRef(input.external?.provider, input.externalRef);
    if (existing !== undefined) {
      return { project: existing, status: "found" };
    }

    return this.create({
      displayName: input.displayName,
      kind: input.kind,
      external: {
        ...(input.external ?? {}),
        externalRef: input.externalRef
      },
      ...(input.source === undefined ? {} : { source: input.source }),
      ...(input.policy === undefined ? {} : { policy: input.policy })
    });
  }

  async get(projectId: string): Promise<ProjectRecord | undefined> {
    return this.#repositories.projects.get(projectId);
  }

  async save(project: ProjectRecord): Promise<ProjectRecord> {
    await this.#repositories.projects.upsert(project);
    return project;
  }

  async findByExternalRef(provider: string | undefined, externalRef: string): Promise<ProjectRecord | undefined> {
    const projects = await this.#repositories.projects.list();
    return projects.find((project) => project.external?.externalRef === externalRef && (provider === undefined || project.external?.provider === provider));
  }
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
