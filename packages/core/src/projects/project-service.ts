import type { CreateProjectRequest, FileSystemBinding, PatchProjectRequest, ProjectExternalRef, ProjectPolicy, ProjectRecord } from "@crewbeelab/waggle-protocol";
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
    const policy = mergeProjectPolicy(input.policy);
    const projectId = this.#idFactory();
    const metadata = metadataFromInput(input);
    const project: ProjectRecord = {
      id: projectId,
      displayName: input.displayName,
      status: "active",
      ...(external === undefined ? {} : { external }),
      policy,
      ...(metadata === undefined ? {} : { metadata }),
      createdAt: now,
      updatedAt: now
    };
    const result = await this.#repositories.projects.create(project);
    await this.#repositories.filesystemBindings.upsert(defaultFileSystemBinding({ project, input, now, policy }));
    return { project, status: result.status === "created" ? "created" : "updated" };
  }

  async upsert(input: CreateProjectRequest): Promise<ProjectServiceCreateResult> {
    const existing = await this.findByExternalRef(input);
    if (existing !== undefined) {
      const now = this.#clock();
      const external = resolveProjectExternal(input);
      const policy = mergeProjectPolicy({ ...existing.policy, ...(input.policy ?? {}) });
      const metadata = metadataFromInput(input);
      const updated: ProjectRecord = {
        ...existing,
        displayName: input.displayName,
        ...(external === undefined ? {} : { external }),
        policy,
        ...(metadata === undefined ? {} : { metadata }),
        updatedAt: now
      };
      await this.#repositories.projects.upsert(updated);
      if (input.filesystem !== undefined) await this.#repositories.filesystemBindings.upsert(defaultFileSystemBinding({ project: updated, input, now, policy }));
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
      ...(patch.metadata === undefined ? {} : { metadata: patch.metadata }),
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

function metadataFromInput(input: CreateProjectRequest): ProjectRecord["metadata"] | undefined {
  const metadata = {
    ...(input.templateId === undefined ? {} : { createdFromTemplate: input.templateId }),
    ...(input.metadata ?? {})
  };
  return Object.keys(metadata).length === 0 ? undefined : metadata;
}

function defaultFileSystemBinding(input: { readonly project: ProjectRecord; readonly input: CreateProjectRequest; readonly now: string; readonly policy: ProjectPolicy }): FileSystemBinding {
  const filesystem = input.input.filesystem;
  const driver = filesystem?.driver ?? (input.input.templateId === "desktop-default" && filesystem?.rootRef !== undefined ? "host_local" : "sandbox_virtual");
  return {
    id: `fsb_${input.project.id}`,
    projectId: input.project.id,
    capabilityProviderId: "waggle.filesystem",
    driver,
    ...(filesystem?.rootRef === undefined ? {} : { rootRef: filesystem.rootRef }),
    stateRootRef: `waggle://projects/${input.project.id}/state`,
    accessMode: filesystem?.accessMode ?? input.policy.defaultAccessMode,
    secretPolicyRef: "default.secret-policy",
    retentionPolicyRef: "default.retention-policy",
    status: "active",
    createdAt: input.now,
    updatedAt: input.now
  };
}
