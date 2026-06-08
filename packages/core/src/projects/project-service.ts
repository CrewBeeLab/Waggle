import { createHash } from "node:crypto";
import type { CreateProjectCapabilityBindingRequest, CreateProjectRequest, FileSystemBinding, JsonObject, PatchProjectCapabilityBindingRequest, PatchProjectRequest, ProjectCapabilityBinding, ProjectCapabilityBindingInput, ProjectExternalRef, ProjectPolicy, ProjectRecord, ProjectTemplate } from "@crewbeelab/waggle-protocol";
import { builtinCapabilityDefinitions, builtinProjectTemplates, defaultProjectPolicy, waggleFilesystemCapabilities } from "@crewbeelab/waggle-protocol";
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
    const template = projectTemplateFor(input.templateId);
    const policy = mergeProjectPolicy(input.policy, template?.defaultPolicy);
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
    await this.upsertDefaultCapabilityBindings({ project, input, now, template });
    return { project, status: result.status === "created" ? "created" : "updated" };
  }

  async upsert(input: CreateProjectRequest): Promise<ProjectServiceCreateResult> {
    const existing = await this.findByExternalRef(input);
    if (existing !== undefined) {
      const now = this.#clock();
      const external = resolveProjectExternal(input);
      const template = projectTemplateFor(input.templateId);
      const policy = mergeProjectPolicy({ ...existing.policy, ...(input.policy ?? {}) }, template?.defaultPolicy);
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
      if (input.capabilityBindings !== undefined || input.templateId !== undefined || input.filesystem !== undefined) await this.upsertDefaultCapabilityBindings({ project: updated, input, now, template });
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

  templates(): readonly ProjectTemplate[] {
    return builtinProjectTemplates;
  }

  template(templateId: string): ProjectTemplate | undefined {
    return projectTemplateFor(templateId);
  }

  previewTemplate(templateId: string, input: Partial<CreateProjectRequest> = {}): { readonly template: ProjectTemplate; readonly project: CreateProjectRequest; readonly policy: ProjectPolicy; readonly filesystem: NonNullable<CreateProjectRequest["filesystem"]>; readonly capabilityBindings: readonly ProjectCapabilityBindingInput[]; readonly metadata: NonNullable<ProjectRecord["metadata"]> } | undefined {
    const template = projectTemplateFor(templateId);
    if (template === undefined) return undefined;
    const policy = mergeProjectPolicy(input.policy, template.defaultPolicy);
    const filesystem = input.filesystem ?? template.defaultFilesystem;
    const metadata = { createdFromTemplate: template.id, ...(input.metadata ?? {}) };
    const project: CreateProjectRequest = {
      displayName: input.displayName ?? template.displayName,
      templateId: template.id,
      metadata,
      filesystem,
      capabilityBindings: capabilityBindingInputsFor({ input: { displayName: input.displayName ?? template.displayName, templateId: template.id, metadata, filesystem, ...(input.capabilityBindings === undefined ? {} : { capabilityBindings: input.capabilityBindings }) }, template })
    };
    return { template, project, policy, filesystem, capabilityBindings: project.capabilityBindings ?? [], metadata };
  }

  async listCapabilityBindings(projectId: string): Promise<readonly ProjectCapabilityBinding[] | undefined> {
    if (await this.#repositories.projects.get(projectId) === undefined) return undefined;
    return (await this.#repositories.projectCapabilityBindings.list()).filter((binding) => binding.projectId === projectId);
  }

  async bindCapability(projectId: string, input: CreateProjectCapabilityBindingRequest): Promise<ProjectCapabilityBinding | undefined> {
    const project = await this.#repositories.projects.get(projectId);
    if (project === undefined || input.capabilities.length === 0) return undefined;
    const now = this.#clock();
    const id = capabilityBindingId(project.id, input);
    const existing = await this.#repositories.projectCapabilityBindings.get(id);
    const binding: ProjectCapabilityBinding = {
      id,
      projectId: project.id,
      providerId: input.providerId,
      ...(input.providerInstallationId === undefined ? {} : { providerInstallationId: input.providerInstallationId }),
      capabilities: uniqueStrings(input.capabilities),
      ...(input.configRef === undefined ? {} : { configRef: input.configRef }),
      ...(input.config === undefined ? {} : { config: input.config }),
      ...(input.policyOverrides === undefined ? {} : { policyOverrides: input.policyOverrides }),
      status: "active",
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    await this.#repositories.projectCapabilityBindings.upsert(binding);
    return binding;
  }

  async patchCapabilityBinding(projectId: string, bindingId: string, patch: PatchProjectCapabilityBindingRequest): Promise<ProjectCapabilityBinding | undefined> {
    const current = await this.#repositories.projectCapabilityBindings.get(bindingId);
    if (current === undefined || current.projectId !== projectId) return undefined;
    const updated: ProjectCapabilityBinding = {
      ...current,
      ...(patch.capabilities === undefined ? {} : { capabilities: uniqueStrings(patch.capabilities) }),
      ...(patch.configRef === undefined ? {} : { configRef: patch.configRef }),
      ...(patch.config === undefined ? {} : { config: patch.config }),
      ...(patch.policyOverrides === undefined ? {} : { policyOverrides: patch.policyOverrides }),
      ...(patch.status === undefined ? {} : { status: patch.status }),
      updatedAt: this.#clock()
    };
    await this.#repositories.projectCapabilityBindings.upsert(updated);
    return updated;
  }

  async disableCapabilityBinding(projectId: string, bindingId: string): Promise<ProjectCapabilityBinding | undefined> {
    return this.patchCapabilityBinding(projectId, bindingId, { status: "disabled" });
  }

  async bindFilesystem(projectId: string, filesystem: NonNullable<CreateProjectRequest["filesystem"]>, canonicalRoot?: string): Promise<FileSystemBinding | undefined> {
    const project = await this.#repositories.projects.get(projectId);
    if (project === undefined) return undefined;
    const now = this.#clock();
    const binding = { ...defaultFileSystemBinding({ project, input: { displayName: project.displayName, filesystem }, now, policy: project.policy }), ...(canonicalRoot === undefined ? {} : { canonicalRoot }) };
    const existing = (await this.#repositories.filesystemBindings.list()).filter((candidate) => candidate.projectId === project.id && candidate.status === "active" && candidate.id !== binding.id);
    for (const current of existing) await this.#repositories.filesystemBindings.upsert({ ...current, status: "disabled", updatedAt: now });
    await this.#repositories.filesystemBindings.upsert(binding);
    await this.bindCapability(project.id, { providerId: "waggle.filesystem", capabilities: waggleFilesystemCapabilities, config: filesystemConfigJson(filesystem) });
    return binding;
  }

  async activeFilesystemBinding(projectId: string): Promise<FileSystemBinding | undefined> {
    return (await this.#repositories.filesystemBindings.list()).find((binding) => binding.projectId === projectId && binding.status === "active");
  }

  private async upsertDefaultCapabilityBindings(input: { readonly project: ProjectRecord; readonly input: CreateProjectRequest; readonly now: string; readonly template: ProjectTemplate | undefined }): Promise<void> {
    const desiredBindings = capabilityBindingInputsFor(input);
    const desiredBindingIds = new Set(desiredBindings.map((binding) => capabilityBindingId(input.project.id, binding)));
    const builtInProviderIds = new Set(builtinCapabilityDefinitions.filter((definition) => definition.builtIn).map((definition) => definition.providerId));
    const existing = (await this.#repositories.projectCapabilityBindings.list()).filter((binding) => binding.projectId === input.project.id && binding.status === "active" && binding.providerInstallationId === undefined && builtInProviderIds.has(binding.providerId));
    for (const current of existing) {
      if (!desiredBindingIds.has(current.id)) await this.#repositories.projectCapabilityBindings.upsert({ ...current, status: "disabled", updatedAt: input.now });
    }
    for (const capabilityBinding of desiredBindings) {
      await this.bindCapability(input.project.id, capabilityBinding);
    }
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

export function mergeProjectPolicy(input: Partial<ProjectPolicy> | undefined, base: ProjectPolicy = defaultProjectPolicy): ProjectPolicy {
  if (input === undefined) return base;
  const policy: ProjectPolicy = {
    ...base,
    ...input,
    confirmation: {
      ...base.confirmation,
      ...(input.confirmation ?? {})
    },
    capabilities: {
      ...base.capabilities,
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
  const template = projectTemplateFor(input.input.templateId);
  const filesystem = input.input.filesystem ?? template?.defaultFilesystem;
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

function projectTemplateFor(templateId: string | undefined): ProjectTemplate | undefined {
  if (templateId === undefined) return undefined;
  return builtinProjectTemplates.find((template) => template.id === templateId);
}

function capabilityBindingInputsFor(input: { readonly input: CreateProjectRequest; readonly template: ProjectTemplate | undefined }): readonly ProjectCapabilityBindingInput[] {
  const template = input.template ?? projectTemplateFor(input.input.templateId);
  const bindings = new Map<string, ProjectCapabilityBindingInput>();
  for (const binding of template?.defaultCapabilityBindings ?? []) bindings.set(capabilityInputKey(binding), binding);
  if (!Array.from(bindings.values()).some((binding) => binding.providerId === "waggle.filesystem")) {
    bindings.set("waggle.filesystem", { providerId: "waggle.filesystem", capabilities: waggleFilesystemCapabilities });
  }
  if (input.input.filesystem !== undefined) {
    bindings.set("waggle.filesystem", { providerId: "waggle.filesystem", capabilities: waggleFilesystemCapabilities, config: filesystemConfigJson(input.input.filesystem) });
  }
  for (const binding of input.input.capabilityBindings ?? []) bindings.set(capabilityInputKey(binding), binding);
  return Array.from(bindings.values()).map((binding) => ({ ...binding, capabilities: uniqueStrings(binding.capabilities) }));
}

function capabilityInputKey(input: ProjectCapabilityBindingInput): string {
  return input.providerInstallationId === undefined ? input.providerId : `${input.providerId}:${input.providerInstallationId}`;
}

function capabilityBindingId(projectId: string, input: Pick<ProjectCapabilityBindingInput, "providerId" | "providerInstallationId">): string {
  return `pcb_${createHash("sha256").update(`${projectId}:${input.providerId}:${input.providerInstallationId ?? "builtin"}`).digest("hex").slice(0, 24)}`;
}

function uniqueStrings(values: readonly string[]): readonly string[] {
  return Array.from(new Set(values.filter((value) => value.length > 0)));
}

function filesystemConfigJson(filesystem: NonNullable<CreateProjectRequest["filesystem"]>): JsonObject {
  return { driver: filesystem.driver, ...(filesystem.rootRef === undefined ? {} : { rootRef: filesystem.rootRef }), ...(filesystem.accessMode === undefined ? {} : { accessMode: filesystem.accessMode }) };
}
