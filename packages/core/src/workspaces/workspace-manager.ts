import { mkdir, realpath, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FileSystemBinding, ProjectRecord, RunWorkspaceView, WorkspacePolicy, WorkspaceRecord } from "@crewbeelab/waggle-protocol";
import { defaultWorkspacePolicy } from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";

export interface WorkspaceManagerOptions {
  readonly repositories: WaggleRepositories;
  readonly dataRoot?: string;
  readonly idFactory?: (prefix: string) => string;
  readonly clock?: () => string;
}

export interface ResolveProjectWorkspaceInput {
  readonly projectId: string;
  readonly purpose: "run" | "artifact" | "memory" | "debug";
}

export interface ResolveProjectWorkspaceResult {
  readonly project: ProjectRecord;
  readonly workspace: WorkspaceRecord;
}

export interface CreateRunWorkspaceViewInput {
  readonly id?: string;
  readonly project: ProjectRecord;
  readonly workspace: WorkspaceRecord;
  readonly runId: string;
}

export class WorkspaceManager {
  readonly #repositories: WaggleRepositories;
  readonly #dataRoot: string;
  readonly #idFactory: (prefix: string) => string;
  readonly #clock: () => string;

  constructor(options: WorkspaceManagerOptions) {
    this.#repositories = options.repositories;
    this.#dataRoot = options.dataRoot ?? path.join(os.homedir(), ".waggle", "projects");
    this.#idFactory = options.idFactory ?? ((prefix) => `${prefix}_${Date.now().toString(36)}`);
    this.#clock = options.clock ?? (() => new Date().toISOString());
  }

  async resolveProjectWorkspace(input: ResolveProjectWorkspaceInput): Promise<ResolveProjectWorkspaceResult> {
    const project = await this.#repositories.projects.get(input.projectId);
    if (project === undefined) {
      throw new Error(`project_not_found:${input.projectId}`);
    }

    if (project.defaultWorkspaceId !== undefined) {
      const workspace = await this.#repositories.workspaces.get(project.defaultWorkspaceId);
      if (workspace !== undefined) return { project, workspace };
    }

    const workspace = await this.createDefaultWorkspace(project);
    const updatedProject: ProjectRecord = {
      ...project,
      defaultWorkspaceId: workspace.id,
      updatedAt: this.#clock()
    };
    await this.#repositories.projects.upsert(updatedProject);
    return { project: updatedProject, workspace };
  }

  async createDefaultWorkspace(project: ProjectRecord): Promise<WorkspaceRecord> {
    const now = this.#clock();
    const workspaceId = this.#idFactory("wsp");
    const filesystemBinding = await this.activeFileSystemBinding(project);
    const layout = await this.resolveWorkspaceLayout(project, workspaceId, filesystemBinding);
    const workspace: WorkspaceRecord = {
      id: workspaceId,
      projectId: project.id,
      role: "project_home",
      backend: layout.backend,
      rootUri: layout.rootUri,
      ...(layout.rootPath === undefined ? {} : { rootPath: layout.rootPath }),
      ...(layout.canonicalRoot === undefined ? {} : { canonicalRoot: layout.canonicalRoot }),
      stateRoot: layout.stateRoot,
      lifecycle: "persistent",
      accessMode: project.policy.defaultAccessMode,
      status: "active",
      policy: compileWorkspacePolicy(project.policy),
      metadata: { os: currentOsTag(), extra: { filesystemBindingId: filesystemBinding.id, filesystemDriver: filesystemBinding.driver } },
      createdAt: now,
      updatedAt: now
    };
    await mkdir(workspace.stateRoot, { recursive: true });
    await this.#repositories.workspaces.create(workspace);
    return workspace;
  }

  async createRunWorkspaceView(input: CreateRunWorkspaceViewInput): Promise<RunWorkspaceView> {
    const now = this.#clock();
    const runDir = path.join(input.workspace.stateRoot, "runs", input.runId);
    const scratchDir = path.join(runDir, "scratch");
    const artifactDir = path.join(runDir, "artifacts");
    const patchDir = path.join(runDir, "patches");
    const contextDir = path.join(runDir, "context");
    await Promise.all([scratchDir, artifactDir, patchDir, contextDir].map((dir) => mkdir(dir, { recursive: true })));

    const view: RunWorkspaceView = {
      id: input.id ?? this.#idFactory("rwv"),
      runId: input.runId,
      projectId: input.project.id,
      workspaceId: input.workspace.id,
      rootUri: input.workspace.rootUri,
      ...(input.workspace.rootPath === undefined ? {} : { rootPath: input.workspace.rootPath }),
      ...(input.workspace.canonicalRoot === undefined ? {} : { canonicalRoot: input.workspace.canonicalRoot }),
      cwdUri: input.workspace.rootUri,
      runDir,
      scratchDir,
      artifactDir,
      patchDir,
      contextDir,
      accessMode: input.workspace.accessMode,
      overlayMode: input.workspace.accessMode === "staged_write" ? "staged_patch" : "none",
      policyHash: stablePolicyHash(input.workspace.policy),
      createdAt: now
    };
    await this.#repositories.runWorkspaceViews.create(view);
    return view;
  }

  private async activeFileSystemBinding(project: ProjectRecord): Promise<FileSystemBinding> {
    const existing = (await this.#repositories.filesystemBindings.list()).find((binding) => binding.projectId === project.id && binding.status === "active");
    if (existing !== undefined) return existing;
    const now = this.#clock();
    const binding: FileSystemBinding = {
      id: `fsb_${project.id}`,
      projectId: project.id,
      capabilityProviderId: "waggle.filesystem",
      driver: "sandbox_virtual",
      stateRootRef: `waggle://projects/${project.id}/state`,
      accessMode: project.policy.defaultAccessMode,
      secretPolicyRef: "default.secret-policy",
      retentionPolicyRef: "default.retention-policy",
      status: "active",
      createdAt: now,
      updatedAt: now
    };
    await this.#repositories.filesystemBindings.upsert(binding);
    return binding;
  }

  private async resolveWorkspaceLayout(project: ProjectRecord, workspaceId: string, filesystemBinding: FileSystemBinding): Promise<{ readonly backend: WorkspaceRecord["backend"]; readonly rootUri: string; readonly rootPath?: string; readonly canonicalRoot?: string; readonly stateRoot: string }> {
    if (filesystemBinding.driver === "host_local") {
      if (filesystemBinding.rootRef === undefined) throw new Error(`filesystem_root_missing:${filesystemBinding.id}`);
      const stats = await stat(filesystemBinding.rootRef);
      if (!stats.isDirectory()) throw new Error(`workspace_root_not_directory:${filesystemBinding.rootRef}`);
      const canonicalRoot = await realpath(filesystemBinding.rootRef);
      return {
        backend: "local_fs",
        rootUri: `file://${canonicalRoot}`,
        rootPath: filesystemBinding.rootRef,
        canonicalRoot,
        stateRoot: path.join(canonicalRoot, ".waggle")
      };
    }

    const projectRoot = path.join(this.#dataRoot, project.id);
    return {
      backend: "logical",
      rootUri: `waggle://projects/${project.id}/home`,
      stateRoot: path.join(projectRoot, workspaceId)
    };
  }
}

export function compileWorkspacePolicy(projectPolicy: ProjectRecord["policy"]): WorkspacePolicy {
  const accessMode = projectPolicy.defaultAccessMode;
  const shell = (() => {
    if (projectPolicy.capabilities.shell === "deny") {
      return {
        ...defaultWorkspacePolicy.shell,
        defaultDecision: "deny" as const,
        allow: [],
        ask: []
      };
    }
    if (projectPolicy.capabilities.shell === "allow") {
      return {
        ...defaultWorkspacePolicy.shell,
        defaultDecision: "allow" as const,
        allow: [...defaultWorkspacePolicy.shell.allow, "cp *", "copy *"]
      };
    }
    return {
      ...defaultWorkspacePolicy.shell,
      defaultDecision: "ask" as const,
      allow: [...defaultWorkspacePolicy.shell.allow, "cp *", "copy *"]
    };
  })();
  return {
    ...defaultWorkspacePolicy,
    stagedWriteRequired: accessMode === "staged_write",
    writableGlobs: accessMode === "read_only" ? [] : defaultWorkspacePolicy.writableGlobs,
    shell
  };
}

function currentOsTag(): "darwin" | "linux" | "windows" {
  if (process.platform === "darwin") return "darwin";
  if (process.platform === "win32") return "windows";
  return "linux";
}

function stablePolicyHash(policy: WorkspacePolicy): string {
  return Buffer.from(JSON.stringify(policy)).toString("base64url").slice(0, 32);
}
