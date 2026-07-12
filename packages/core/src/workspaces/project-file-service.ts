import { createHash } from "node:crypto";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { ProjectFileContentResponse, ProjectFileErrorCode, ProjectFileTreeEntry, ProjectFilesResponse, WorkspaceRecord } from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";
import { matchWorkspaceGlob, validateWorkspacePath } from "./path-guard.js";
import type { WorkspaceManager } from "./workspace-manager.js";

export interface ProjectFileServiceOptions {
  readonly repositories: Pick<WaggleRepositories, "projects" | "agentSessions" | "filesystemBindings">;
  readonly workspaceManager: Pick<WorkspaceManager, "resolveProjectWorkspace">;
}

export type ProjectFileServiceResult<T> =
  | { readonly status: "ok"; readonly value: T }
  | { readonly status: "error"; readonly error: ProjectFileErrorCode; readonly reason?: string };

export interface ListProjectFilesInput {
  readonly projectId: string;
  readonly actorRef: string;
  readonly path?: string;
  readonly depth?: number;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface ReadProjectFileInput {
  readonly projectId: string;
  readonly actorRef: string;
  readonly path: string;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly maxBytes?: number;
}

export class ProjectFileService {
  readonly #repositories: ProjectFileServiceOptions["repositories"];
  readonly #workspaceManager: ProjectFileServiceOptions["workspaceManager"];

  constructor(options: ProjectFileServiceOptions) {
    this.#repositories = options.repositories;
    this.#workspaceManager = options.workspaceManager;
  }

  async list(input: ListProjectFilesInput): Promise<ProjectFileServiceResult<ProjectFilesResponse>> {
    const scope = await this.resolveScope(input.projectId, input.actorRef);
    if (scope.status === "error") return scope;
    const workspace = scope.value.workspace;
    const requestedPath = normalizePublicPath(input.path ?? ".");
    const decision = validateWorkspacePath({ workspace, policy: workspace.policy, userPath: requestedPath, operation: "read" });
    if (decision.decision !== "allow" || decision.absolutePath === undefined || decision.relativePath === undefined) return pathError(decision.reason);
    const canonicalPath = await this.canonicalPathInsideWorkspace(workspace, decision.absolutePath);
    if (canonicalPath.status === "error") return canonicalPath;
    const rootStats = await stat(canonicalPath.value).catch(() => undefined);
    if (rootStats === undefined) return { status: "error", error: "not_found" };
    if (!rootStats.isDirectory()) return { status: "error", error: "unavailable", reason: "not_a_directory" };

    const depth = clampInteger(input.depth, 1, 8, 2);
    const limit = clampInteger(input.limit, 1, 500, 200);
    const offsetResult = decodeCursor(input.cursor, decision.relativePath, depth);
    if (offsetResult.status === "error") return offsetResult;
    const entries = await this.walk(workspace, canonicalPath.value, decision.relativePath, depth);
    const page = entries.slice(offsetResult.value, offsetResult.value + limit);
    const nextOffset = offsetResult.value + page.length;
    const truncated = nextOffset < entries.length;
    return {
      status: "ok",
      value: {
        projectId: input.projectId,
        path: publicRelativePath(decision.relativePath),
        entries: page,
        truncated,
        ...(truncated ? { nextCursor: encodeCursor(nextOffset, decision.relativePath, depth) } : {})
      }
    };
  }

  async read(input: ReadProjectFileInput): Promise<ProjectFileServiceResult<ProjectFileContentResponse>> {
    const scope = await this.resolveScope(input.projectId, input.actorRef);
    if (scope.status === "error") return scope;
    const workspace = scope.value.workspace;
    const requestedPath = normalizePublicPath(input.path);
    const decision = validateWorkspacePath({ workspace, policy: workspace.policy, userPath: requestedPath, operation: "read" });
    if (decision.decision !== "allow" || decision.absolutePath === undefined || decision.relativePath === undefined) return pathError(decision.reason);
    const canonicalPath = await this.canonicalPathInsideWorkspace(workspace, decision.absolutePath);
    if (canonicalPath.status === "error") return canonicalPath;
    const fileStats = await stat(canonicalPath.value).catch(() => undefined);
    if (fileStats === undefined) return { status: "error", error: "not_found" };
    if (!fileStats.isFile()) return { status: "error", error: "unavailable", reason: "not_a_file" };

    const maxBytes = clampInteger(input.maxBytes, 1, workspace.policy.maxFileBytes, Math.min(64_000, workspace.policy.maxFileBytes));
    const bytes = await readFile(canonicalPath.value);
    if (bytes.subarray(0, Math.min(bytes.length, maxBytes)).includes(0)) return { status: "error", error: "unavailable", reason: "binary_file" };
    const byteTruncated = bytes.length > maxBytes;
    const text = bytes.subarray(0, maxBytes).toString("utf8");
    const lines = text.split(/\r?\n/u);
    const totalLines = lines.length;
    const startLine = clampInteger(input.startLine, 1, Math.max(1, totalLines), 1);
    const requestedEnd = clampInteger(input.endLine, startLine, Math.max(startLine, totalLines), Math.min(totalLines, startLine + 999));
    const endLine = Math.min(requestedEnd, startLine + 999);
    const content = lines.slice(startLine - 1, endLine).join("\n");
    return {
      status: "ok",
      value: {
        projectId: input.projectId,
        path: publicRelativePath(decision.relativePath),
        content,
        encoding: "utf-8",
        contentHash: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
        startLine,
        endLine,
        totalLines,
        truncated: byteTruncated || endLine < totalLines
      }
    };
  }

  private async resolveScope(projectId: string, actorRef: string): Promise<ProjectFileServiceResult<{ readonly workspace: WorkspaceRecord }>> {
    const project = await this.#repositories.projects.get(projectId);
    if (project === undefined) return { status: "error", error: "not_found", reason: "project_not_found" };
    if (project.status !== "active" || project.policy.capabilities.filesystem === "none") return { status: "error", error: "denied", reason: "project_filesystem_denied" };
    const sessions = await this.#repositories.agentSessions.list();
    const actorSession = sessions.find((session) => session.projectId === projectId && session.actorUserId === actorRef);
    if (actorSession === undefined) return { status: "error", error: "denied", reason: "actor_not_bound_to_project" };
    const bindings = await this.#repositories.filesystemBindings.list();
    if (!bindings.some((binding) => binding.projectId === projectId && binding.status === "active")) return { status: "error", error: "unavailable", reason: "filesystem_binding_unavailable" };
    try {
      const resolved = await this.#workspaceManager.resolveProjectWorkspace({ projectId, purpose: "debug" });
      if (resolved.workspace.status !== "active" || resolved.workspace.canonicalRoot === undefined) return { status: "error", error: "unavailable", reason: "workspace_unavailable" };
      return { status: "ok", value: { workspace: resolved.workspace } };
    } catch (error) {
      return { status: "error", error: "unavailable", reason: error instanceof Error ? error.message : "workspace_unavailable" };
    }
  }

  private async canonicalPathInsideWorkspace(workspace: WorkspaceRecord, absolutePath: string): Promise<ProjectFileServiceResult<string>> {
    const found = await realpath(absolutePath).catch(() => undefined);
    if (found === undefined) return { status: "error", error: "not_found" };
    const root = workspace.canonicalRoot;
    if (root === undefined) return { status: "error", error: "unavailable", reason: "workspace_unavailable" };
    const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
    if (found !== root && !found.startsWith(rootPrefix)) return { status: "error", error: "denied", reason: "workspace_escape_denied" };
    return { status: "ok", value: found };
  }

  private async walk(workspace: WorkspaceRecord, absoluteRoot: string, relativeRoot: string, maxDepth: number): Promise<ProjectFileTreeEntry[]> {
    const output: ProjectFileTreeEntry[] = [];
    const visit = async (absoluteDirectory: string, relativeDirectory: string, depth: number): Promise<void> => {
      const children = await readdir(absoluteDirectory, { withFileTypes: true }).catch(() => []);
      children.sort((left, right) => left.name.localeCompare(right.name));
      for (const child of children) {
        const relativePath = path.join(relativeDirectory, child.name);
        const publicPath = publicRelativePath(relativePath);
        if (workspace.policy.ignoreGlobs.some((glob) => matchWorkspaceGlob(publicPath, glob))) continue;
        const decision = validateWorkspacePath({ workspace, policy: workspace.policy, userPath: relativePath, operation: "read" });
        if (decision.decision !== "allow" || decision.absolutePath === undefined) continue;
        if (child.isSymbolicLink()) continue;
        const childStats = await stat(decision.absolutePath).catch(() => undefined);
        if (childStats === undefined) continue;
        const kind: ProjectFileTreeEntry["kind"] = child.isDirectory() ? "directory" : child.isFile() ? "file" : "other";
        output.push({ path: publicPath, name: child.name, kind, ...(kind === "file" ? { size: childStats.size } : {}), modifiedAt: childStats.mtime.toISOString() });
        if (kind === "directory" && depth < maxDepth) await visit(decision.absolutePath, relativePath, depth + 1);
      }
    };
    await visit(absoluteRoot, relativeRoot, 1);
    return output;
  }
}

function pathError(reason: string): ProjectFileServiceResult<never> {
  return { status: "error", error: reason === "secret_path_denied" ? "secret_redacted" : "denied", reason };
}

function normalizePublicPath(value: string): string {
  const normalized = value.replaceAll("\\", "/").replace(/^\.\//u, "");
  return normalized.length === 0 ? "." : normalized;
}

function publicRelativePath(value: string): string {
  return value.replaceAll("\\", "/");
}

function clampInteger(value: number | undefined, min: number, max: number, fallback: number): number {
  return Number.isInteger(value) ? Math.min(max, Math.max(min, value as number)) : fallback;
}

function encodeCursor(offset: number, requestedPath: string, depth: number): string {
  return Buffer.from(JSON.stringify({ offset, path: requestedPath, depth }), "utf8").toString("base64url");
}

function decodeCursor(cursor: string | undefined, requestedPath: string, depth: number): ProjectFileServiceResult<number> {
  if (cursor === undefined) return { status: "ok", value: 0 };
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("invalid_cursor");
    const record = value as Record<string, unknown>;
    if (!Number.isInteger(record.offset) || (record.offset as number) < 0 || record.path !== requestedPath || record.depth !== depth) throw new Error("invalid_cursor");
    return { status: "ok", value: record.offset as number };
  } catch {
    return { status: "error", error: "unavailable", reason: "invalid_cursor" };
  }
}
