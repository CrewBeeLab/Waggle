import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AgentRunRecord, JsonObject, RunWorkspaceView, WorkspaceFileOperation, WorkspaceRecord } from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";
import { matchWorkspaceGlob, validateWorkspacePath } from "./path-guard.js";

export interface WorkspaceToolRepositories extends Pick<WaggleRepositories, "workspaces" | "runWorkspaceViews" | "workspaceFileOperations"> {}

export interface WorkspaceToolServiceOptions {
  readonly repositories: WorkspaceToolRepositories;
  readonly now?: () => string;
}

export interface ExecuteWorkspaceToolInput {
  readonly run: AgentRunRecord;
  readonly toolCallId: string;
  readonly toolName: string;
  readonly input: JsonObject;
}

export interface ExecuteWorkspaceToolResult {
  readonly output: JsonObject;
}

interface ResolvedWorkspaceScope {
  readonly workspace: WorkspaceRecord;
  readonly view?: RunWorkspaceView;
}

export class WorkspaceToolService {
  readonly #repositories: WorkspaceToolRepositories;
  readonly #now: () => string;

  constructor(options: WorkspaceToolServiceOptions) {
    this.#repositories = options.repositories;
    this.#now = options.now ?? (() => new Date().toISOString());
  }

  async execute(input: ExecuteWorkspaceToolInput): Promise<ExecuteWorkspaceToolResult | undefined> {
    if (!input.toolName.startsWith("workspace.")) return undefined;
    const scope = await this.resolveScope(input.run);
    if (scope === undefined) return { output: { ok: false, error: "workspace_not_found" } };
    if (input.toolName === "workspace.tree") return { output: await this.executeTreeTool(input, scope) };
    if (input.toolName === "workspace.read") return { output: await this.executeReadTool(input, scope) };
    if (input.toolName === "workspace.glob") return { output: await this.executeGlobTool(input, scope) };
    if (input.toolName === "workspace.search") return { output: await this.executeSearchTool(input, scope) };
    if (input.toolName === "workspace.artifact.create") return { output: await this.executeArtifactCreateTool(input, scope) };
    return { output: { ok: false, error: "unknown_workspace_tool", toolName: input.toolName } };
  }

  private async resolveScope(run: AgentRunRecord): Promise<ResolvedWorkspaceScope | undefined> {
    const workspace = await this.#repositories.workspaces.get(run.workspaceId);
    if (workspace === undefined) return undefined;
    const view = run.workspaceViewId === undefined ? undefined : await this.#repositories.runWorkspaceViews.get(run.workspaceViewId);
    return { workspace, ...(view === undefined ? {} : { view }) };
  }

  private async executeTreeTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const root = readString(input.input.path) ?? ".";
    const limit = readInteger(input.input.limit, 200);
    const decision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: root, operation: "read" });
    if (decision.decision !== "allow" || decision.absolutePath === undefined) {
      await this.recordOperation(input, scope.workspace, "tree", root, decision.decision, decision.reason);
      return { entries: [], denied: true, reason: decision.reason };
    }
    const entries = await this.walk(scope.workspace, decision.absolutePath, decision.relativePath ?? ".", limit);
    await this.recordOperation(input, scope.workspace, "tree", decision.relativePath, "allow", "workspace_tree_listed");
    return { path: decision.relativePath ?? ".", entries, truncated: entries.length >= limit };
  }

  private async executeReadTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const requestedPath = readString(input.input.path);
    if (requestedPath === undefined) return { error: "path_required" };
    const decision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: requestedPath, operation: "read" });
    if (decision.decision !== "allow" || decision.absolutePath === undefined) {
      await this.recordOperation(input, scope.workspace, "read", requestedPath, decision.decision, decision.reason);
      return { path: requestedPath, denied: true, reason: decision.reason };
    }
    const fileStats = await stat(decision.absolutePath).catch(() => undefined);
    if (fileStats === undefined || !fileStats.isFile()) {
      await this.recordOperation(input, scope.workspace, "read", decision.relativePath, "deny", "not_a_file");
      return { path: decision.relativePath, denied: true, reason: "not_a_file" };
    }
    const maxBytes = scope.workspace.policy.maxFileBytes;
    const bytes = await readFile(decision.absolutePath);
    const truncated = bytes.length > maxBytes;
    const content = bytes.subarray(0, maxBytes).toString("utf8");
    const ranged = applyLineRange(content, readInteger(input.input.startLine), readInteger(input.input.endLine));
    const hash = hashBuffer(bytes);
    await this.recordOperation(input, scope.workspace, "read", decision.relativePath, "allow", "workspace_file_read", hash);
    return { path: decision.relativePath, content: ranged.content, truncated, contentHash: hash, ...(ranged.startLine === undefined ? {} : { startLine: ranged.startLine }), ...(ranged.endLine === undefined ? {} : { endLine: ranged.endLine }) };
  }

  private async executeGlobTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const pattern = readString(input.input.pattern) ?? "**/*";
    const entries = await this.listReadableFiles(input, scope, scope.workspace.policy.maxSearchResults);
    const matches = entries.filter((entry) => matchWorkspaceGlob(entry, pattern));
    await this.recordOperation(input, scope.workspace, "glob", pattern, "allow", "workspace_glob_completed");
    return { pattern, matches, truncated: matches.length >= scope.workspace.policy.maxSearchResults };
  }

  private async executeSearchTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const query = readString(input.input.query);
    if (query === undefined || query.length === 0) return { error: "query_required" };
    const files = await this.listReadableFiles(input, scope, scope.workspace.policy.maxSearchResults);
    const matches: JsonObject[] = [];
    for (const relativePath of files) {
      if (matches.length >= scope.workspace.policy.maxSearchResults) break;
      const decision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: relativePath, operation: "read" });
      if (decision.decision !== "allow" || decision.absolutePath === undefined) continue;
      const content = await readFile(decision.absolutePath, "utf8").catch(() => undefined);
      if (content === undefined) continue;
      const lines = content.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (matches.length < scope.workspace.policy.maxSearchResults && line.includes(query)) matches.push({ path: relativePath, line: index + 1, preview: line.slice(0, 240) });
      });
    }
    await this.recordOperation(input, scope.workspace, "search", readString(input.input.path) ?? ".", "allow", "workspace_search_completed");
    return { query, matches, truncated: matches.length >= scope.workspace.policy.maxSearchResults };
  }

  private async executeArtifactCreateTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const view = scope.view;
    if (view === undefined) return { error: "run_workspace_view_required" };
    const title = readString(input.input.title) ?? "artifact";
    const kind = readString(input.input.kind) ?? "markdown";
    const content = readString(input.input.content) ?? JSON.stringify(input.input.content ?? input.input, null, 2);
    await mkdir(view.artifactDir, { recursive: true });
    const fileName = `${slugify(title)}-${randomUUID().slice(0, 8)}.${extensionForKind(kind)}`;
    const artifactPath = path.join(view.artifactDir, fileName);
    await writeFile(artifactPath, content, "utf8");
    const afterHash = hashString(content);
    await this.recordOperation(input, scope.workspace, "artifact", fileName, "allow", "workspace_artifact_created", undefined, afterHash);
    return { artifactId: `artifact_${input.run.id}_${fileName}`, title, kind, path: fileName, uri: `file://${artifactPath}`, contentHash: afterHash };
  }

  private async listReadableFiles(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope, limit: number): Promise<readonly string[]> {
    const root = scope.workspace.canonicalRoot;
    if (root === undefined) return [];
    const entries = await this.walk(scope.workspace, root, ".", limit);
    return entries.filter((entry) => entry.type === "file").map((entry) => entry.path);
  }

  private async walk(workspace: WorkspaceRecord, absoluteRoot: string, relativeRoot: string, limit: number): Promise<Array<{ readonly path: string; readonly type: "file" | "directory" }>> {
    const results: Array<{ readonly path: string; readonly type: "file" | "directory" }> = [];
    const visit = async (absolutePath: string, relativePath: string): Promise<void> => {
      if (results.length >= limit) return;
      const entries = await readdir(absolutePath, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (results.length >= limit) break;
        const childRelative = relativePath === "." ? entry.name : `${relativePath}/${entry.name}`;
        if (matchWorkspaceGlob(childRelative, "**/.waggle/**") || matchWorkspaceGlob(childRelative, ".waggle/**")) continue;
        const decision = validateWorkspacePath({ workspace, policy: workspace.policy, userPath: childRelative, operation: entry.isDirectory() ? "glob" : "read" });
        if (decision.decision !== "allow") continue;
        results.push({ path: childRelative, type: entry.isDirectory() ? "directory" : "file" });
        if (entry.isDirectory()) await visit(path.join(absolutePath, entry.name), childRelative);
      }
    };
    await visit(absoluteRoot, relativeRoot);
    return results;
  }

  private async recordOperation(input: ExecuteWorkspaceToolInput, workspace: WorkspaceRecord, operation: WorkspaceFileOperation["operation"], targetPath: string | undefined, decision: WorkspaceFileOperation["decision"], reason: string, beforeHash?: string, afterHash?: string): Promise<void> {
    await this.#repositories.workspaceFileOperations.create({
      id: `wfo_${randomUUID()}`,
      projectId: workspace.projectId,
      workspaceId: workspace.id,
      runId: input.run.id,
      toolCallId: input.toolCallId,
      operation,
      ...(targetPath === undefined ? {} : { path: targetPath }),
      decision,
      reason,
      ...(beforeHash === undefined ? {} : { beforeHash }),
      ...(afterHash === undefined ? {} : { afterHash }),
      createdAt: this.#now()
    });
  }
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readInteger(value: unknown, fallback?: number): number {
  return Number.isInteger(value) ? value as number : fallback ?? 0;
}

function applyLineRange(content: string, startLine: number, endLine: number): { readonly content: string; readonly startLine?: number; readonly endLine?: number } {
  if (startLine <= 0 && endLine <= 0) return { content };
  const lines = content.split(/\r?\n/);
  const start = Math.max(1, startLine || 1);
  const end = Math.min(lines.length, endLine || lines.length);
  return { content: lines.slice(start - 1, end).join("\n"), startLine: start, endLine: end };
}

function hashBuffer(value: Buffer): string {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function hashString(value: string): string {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "artifact";
}

function extensionForKind(kind: string): string {
  if (kind === "json") return "json";
  if (kind === "text") return "txt";
  if (kind === "patch") return "patch";
  return "md";
}
