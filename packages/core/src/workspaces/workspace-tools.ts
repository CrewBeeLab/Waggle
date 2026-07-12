import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AgentRunRecord, JsonObject, RunWorkspaceView, ShellPolicy, WorkspaceFileOperation, WorkspaceRecord } from "@crewbeelab/waggle-protocol";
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
  readonly confirmationGrant?: {
    readonly confirmationId: string;
    readonly toolCallId: string;
  };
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
    if (input.toolName === "shell.exec") {
      const scope = await this.resolveScope(input.run);
      if (scope === undefined) return { output: { ok: false, error: "workspace_not_found" } };
      return { output: await this.executeShellTool(input, scope) };
    }
    if (!input.toolName.startsWith("workspace.")) return undefined;
    const scope = await this.resolveScope(input.run);
    if (scope === undefined) return { output: { ok: false, error: "workspace_not_found" } };
    if (input.toolName === "workspace.tree") return { output: await this.executeTreeTool(input, scope) };
    if (input.toolName === "workspace.read") return { output: await this.executeReadTool(input, scope) };
    if (input.toolName === "workspace.glob") return { output: await this.executeGlobTool(input, scope) };
    if (input.toolName === "workspace.search") return { output: await this.executeSearchTool(input, scope) };
    if (input.toolName === "workspace.patch") return { output: await this.executePatchTool(input, scope) };
    if (input.toolName === "workspace.diff") return { output: await this.executeDiffTool(input, scope) };
    if (input.toolName === "workspace.revert") return { output: await this.executeRevertTool(input, scope) };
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

  private async executeShellTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const command = readString(input.input.command);
    if (command === undefined) return { ok: false, error: "command_required" };
    if (scope.workspace.canonicalRoot === undefined) {
      await this.recordOperation(input, scope.workspace, "shell", command, "deny", "workspace_shell_requires_local_filesystem");
      return { ok: false, denied: true, reason: "workspace_shell_requires_local_filesystem" };
    }

    const parsed = parseShellCommand(command);
    if (parsed.error !== undefined || parsed.argv.length === 0) {
      await this.recordOperation(input, scope.workspace, "shell", command, "deny", parsed.error ?? "invalid_shell_command");
      return { ok: false, denied: true, reason: parsed.error ?? "invalid_shell_command" };
    }

    const cwdInput = readString(input.input.cwd) ?? ".";
    const cwdDecision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: cwdInput, operation: "read" });
    if (cwdDecision.decision !== "allow" || cwdDecision.absolutePath === undefined || cwdDecision.relativePath === undefined) {
      await this.recordOperation(input, scope.workspace, "shell", cwdInput, cwdDecision.decision, cwdDecision.reason);
      return { ok: false, denied: cwdDecision.decision === "deny", requiresConfirmation: cwdDecision.decision === "ask", reason: cwdDecision.reason };
    }
    const cwdStats = await stat(cwdDecision.absolutePath).catch(() => undefined);
    if (cwdStats === undefined || !cwdStats.isDirectory()) {
      await this.recordOperation(input, scope.workspace, "shell", cwdDecision.relativePath, "deny", "cwd_not_directory");
      return { ok: false, denied: true, reason: "cwd_not_directory" };
    }

    const policyDecision = evaluateShellPolicy(scope.workspace.policy.shell, command);
    const confirmed = policyDecision.decision === "ask" && input.confirmationGrant?.toolCallId === input.toolCallId;
    if (policyDecision.decision !== "allow" && !confirmed) {
      await this.recordOperation(input, scope.workspace, "shell", command, policyDecision.decision, policyDecision.reason);
      return { ok: false, denied: policyDecision.decision === "deny", requiresConfirmation: policyDecision.decision === "ask", reason: policyDecision.reason };
    }

    if (isCopyCommand(parsed.argv)) {
      return await this.executeShellCopy(input, scope, command, parsed.argv);
    }

    if (isEchoCommand(parsed.argv)) {
      const stdout = `${parsed.argv.slice(1).join(" ")}\n`;
      await this.recordOperation(input, scope.workspace, "shell", command, "allow", "shell_command_executed");
      return { ok: true, command, exitCode: 0, stdout, stderr: "", timedOut: false, truncated: false };
    }

    const timeoutMs = boundedTimeoutMs(input.input.timeoutMs, scope.workspace.policy.shell.timeoutSeconds);
    const outputMaxBytes = scope.workspace.policy.shell.outputMaxBytes;
    const result = await runProcess({
      executable: parsed.argv[0] ?? "",
      args: parsed.argv.slice(1),
      cwd: cwdDecision.absolutePath,
      timeoutMs,
      outputMaxBytes
    });
    await this.recordOperation(input, scope.workspace, "shell", command, result.ok ? "allow" : "deny", result.timedOut ? "shell_command_timed_out" : "shell_command_executed");
    return { ok: result.ok, command, exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr, timedOut: result.timedOut, truncated: result.truncated };
  }

  private async executeShellCopy(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope, command: string, argv: readonly string[]): Promise<JsonObject> {
    if (argv.length !== 3) {
      await this.recordOperation(input, scope.workspace, "shell", command, "deny", "copy_requires_source_and_destination");
      return { ok: false, denied: true, reason: "copy_requires_source_and_destination" };
    }
    const source = argv[1] ?? "";
    const destination = argv[2] ?? "";
    const sourceDecision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: source, operation: "read" });
    if (sourceDecision.decision !== "allow" || sourceDecision.absolutePath === undefined || sourceDecision.relativePath === undefined) {
      await this.recordOperation(input, scope.workspace, "shell", source, sourceDecision.decision, sourceDecision.reason);
      return { ok: false, denied: sourceDecision.decision === "deny", requiresConfirmation: sourceDecision.decision === "ask", reason: sourceDecision.reason };
    }
    const destinationDecision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: destination, operation: "write" });
    if (destinationDecision.decision !== "allow" || destinationDecision.absolutePath === undefined || destinationDecision.relativePath === undefined) {
      await this.recordOperation(input, scope.workspace, "shell", destination, destinationDecision.decision, destinationDecision.reason);
      return { ok: false, denied: destinationDecision.decision === "deny", requiresConfirmation: destinationDecision.decision === "ask", reason: destinationDecision.reason };
    }
    const sourceStats = await stat(sourceDecision.absolutePath).catch(() => undefined);
    if (sourceStats === undefined || !sourceStats.isFile()) {
      await this.recordOperation(input, scope.workspace, "shell", sourceDecision.relativePath, "deny", "copy_source_not_file");
      return { ok: false, denied: true, reason: "copy_source_not_file" };
    }
    await mkdir(path.dirname(destinationDecision.absolutePath), { recursive: true });
    await copyFile(sourceDecision.absolutePath, destinationDecision.absolutePath);
    const beforeHash = hashBuffer(await readFile(sourceDecision.absolutePath));
    const afterHash = hashBuffer(await readFile(destinationDecision.absolutePath));
    await this.recordOperation(input, scope.workspace, "shell", `${sourceDecision.relativePath}->${destinationDecision.relativePath}`, "allow", "workspace_shell_copy_completed", beforeHash, afterHash);
    return { ok: true, command, exitCode: 0, stdout: "", stderr: "", truncated: false };
  }

  private async executePatchTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const view = scope.view;
    if (view === undefined) return { error: "run_workspace_view_required" };
    const patchText = readString(input.input.patchText);
    if (patchText === undefined) return { error: "patch_text_required" };
    if (Buffer.byteLength(patchText, "utf8") > scope.workspace.policy.maxPatchBytes) return { error: "patch_too_large", maxPatchBytes: scope.workspace.policy.maxPatchBytes };

    const parsed = parseWorkspacePatch(patchText);
    if (parsed.error !== undefined) return { error: "invalid_patch", reason: parsed.error };
    if (parsed.sections.length === 0) return { error: "empty_patch" };

    const backupRecords: PatchBackupRecord[] = [];
    const changedFiles: string[] = [];
    for (const section of parsed.sections) {
      const operation = section.kind === "delete" ? "delete" : "write";
      const decision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: section.path, operation });
      if (decision.decision !== "allow" || decision.absolutePath === undefined || decision.relativePath === undefined) {
        await this.recordOperation(input, scope.workspace, "patch", section.path, decision.decision, decision.reason);
        return { applied: false, denied: true, path: section.path, reason: decision.reason };
      }
      if (section.kind === "delete") {
        await this.recordOperation(input, scope.workspace, "patch", decision.relativePath, "deny", "destructive_patch_denied");
        return { applied: false, denied: true, path: decision.relativePath, reason: "destructive_patch_denied" };
      }
      const before = await readFile(decision.absolutePath).catch(() => undefined);
      if (section.kind === "add" && before !== undefined) {
        await this.recordOperation(input, scope.workspace, "patch", decision.relativePath, "deny", "add_file_already_exists");
        return { applied: false, denied: true, path: decision.relativePath, reason: "add_file_already_exists" };
      }
      if (section.kind === "update" && before === undefined) {
        await this.recordOperation(input, scope.workspace, "patch", decision.relativePath, "deny", "update_file_not_found");
        return { applied: false, denied: true, path: decision.relativePath, reason: "update_file_not_found" };
      }
      const currentContent = before?.toString("utf8") ?? "";
      const nextContent = section.kind === "add" ? section.content : applyWorkspaceUpdatePatch(currentContent, section.lines);
      if (nextContent === undefined) {
        await this.recordOperation(input, scope.workspace, "patch", decision.relativePath, "deny", "patch_context_not_found");
        return { applied: false, denied: true, path: decision.relativePath, reason: "patch_context_not_found" };
      }
      backupRecords.push({
        path: decision.relativePath,
        existed: before !== undefined,
        ...(before === undefined ? {} : { contentBase64: before.toString("base64"), beforeHash: hashBuffer(before) })
      });
      await mkdir(path.dirname(decision.absolutePath), { recursive: true });
      await writeFile(decision.absolutePath, nextContent, "utf8");
      changedFiles.push(decision.relativePath);
    }

    await mkdir(view.patchDir, { recursive: true });
    const diffRef = path.join(view.patchDir, `${input.toolCallId}.patch`);
    const backupRef = path.join(view.patchDir, `${input.toolCallId}.backup.json`);
    await writeFile(diffRef, patchText, "utf8");
    await writeFile(backupRef, JSON.stringify({ toolCallId: input.toolCallId, files: backupRecords }, null, 2), "utf8");
    const afterHash = hashString(JSON.stringify(changedFiles));
    await this.recordOperation(input, scope.workspace, "patch", changedFiles.join(","), "allow", "workspace_patch_applied", undefined, afterHash, diffRef);
    return { applied: true, changedFiles, diffRef, backupRef, staged: scope.workspace.accessMode === "staged_write" };
  }

  private async executeDiffTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const operations = (await this.#repositories.workspaceFileOperations.list())
      .filter((operation) => operation.runId === input.run.id && (operation.operation === "patch" || operation.operation === "revert") && operation.decision === "allow");
    const changedFiles = [...new Set(operations.flatMap((operation) => operation.path?.split(",").filter((value) => value.length > 0) ?? []))];
    await this.recordOperation(input, scope.workspace, "diff", undefined, "allow", "workspace_diff_summarized");
    return { changedFiles, operations: operations.map((operation) => ({ id: operation.id, toolCallId: operation.toolCallId, operation: operation.operation, path: operation.path, decision: operation.decision, reason: operation.reason, diffRef: operation.diffRef })) };
  }

  private async executeRevertTool(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope): Promise<JsonObject> {
    const view = scope.view;
    if (view === undefined) return { error: "run_workspace_view_required" };
    const patchOperations = (await this.#repositories.workspaceFileOperations.list())
      .filter((operation) => operation.runId === input.run.id && operation.operation === "patch" && operation.decision === "allow")
      .reverse();
    const revertedFiles: string[] = [];
    for (const operation of patchOperations) {
      const backup = await readPatchBackup(path.join(view.patchDir, `${operation.toolCallId}.backup.json`));
      if (backup === undefined) continue;
      for (const file of backup.files) {
        const decision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: file.path, operation: file.existed ? "write" : "delete" });
        if (decision.decision !== "allow" || decision.absolutePath === undefined) continue;
        if (file.existed) {
          await mkdir(path.dirname(decision.absolutePath), { recursive: true });
          await writeFile(decision.absolutePath, Buffer.from(file.contentBase64 ?? "", "base64"));
        } else {
          await unlink(decision.absolutePath).catch(() => undefined);
        }
        revertedFiles.push(file.path);
      }
    }
    await this.recordOperation(input, scope.workspace, "revert", revertedFiles.join(","), "allow", "workspace_patch_reverted");
    return { reverted: true, revertedFiles: [...new Set(revertedFiles)] };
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

  private async recordOperation(input: ExecuteWorkspaceToolInput, workspace: WorkspaceRecord, operation: WorkspaceFileOperation["operation"], targetPath: string | undefined, decision: WorkspaceFileOperation["decision"], reason: string, beforeHash?: string, afterHash?: string, diffRef?: string): Promise<void> {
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
      ...(diffRef === undefined ? {} : { diffRef }),
      createdAt: this.#now()
    });
  }
}

type WorkspacePatchSection =
  | { readonly kind: "add"; readonly path: string; readonly content: string; readonly lines: readonly string[] }
  | { readonly kind: "update"; readonly path: string; readonly lines: readonly string[] }
  | { readonly kind: "delete"; readonly path: string; readonly lines: readonly string[] };

interface ParseWorkspacePatchResult {
  readonly sections: readonly WorkspacePatchSection[];
  readonly error?: string;
}

interface PatchBackupRecord {
  readonly path: string;
  readonly existed: boolean;
  readonly contentBase64?: string;
  readonly beforeHash?: string;
}

interface PatchBackupFile {
  readonly toolCallId: string;
  readonly files: readonly PatchBackupRecord[];
}

function parseWorkspacePatch(patchText: string): ParseWorkspacePatchResult {
  const lines = patchText.split(/\r?\n/);
  const sections: WorkspacePatchSection[] = [];
  let current: { kind: WorkspacePatchSection["kind"]; path: string; lines: string[] } | undefined;
  const flush = (): void => {
    if (current === undefined) return;
    if (current.kind === "add") sections.push({ kind: "add", path: current.path, lines: [...current.lines], content: current.lines.filter((line) => line.startsWith("+")).map((line) => line.slice(1)).join("\n") });
    else sections.push({ kind: current.kind, path: current.path, lines: [...current.lines] });
    current = undefined;
  };
  for (const line of lines) {
    if (line === "*** Begin Patch" || line === "*** End Patch") continue;
    const addMatch = /^\*\*\* Add File: (.+)$/.exec(line);
    const updateMatch = /^\*\*\* Update File: (.+)$/.exec(line);
    const deleteMatch = /^\*\*\* Delete File: (.+)$/.exec(line);
    if (addMatch !== null || updateMatch !== null || deleteMatch !== null) {
      flush();
      const match = addMatch ?? updateMatch ?? deleteMatch;
      if (match === null) return { sections, error: "invalid_section_header" };
      current = { kind: addMatch !== null ? "add" : updateMatch !== null ? "update" : "delete", path: match[1]?.trim() ?? "", lines: [] };
      if (current.path.length === 0) return { sections, error: "empty_section_path" };
      continue;
    }
    if (current !== undefined) current.lines.push(line);
  }
  flush();
  return { sections };
}

function applyWorkspaceUpdatePatch(currentContent: string, patchLines: readonly string[]): string | undefined {
  const oldLines: string[] = [];
  const newLines: string[] = [];
  for (const line of patchLines) {
    if (line.startsWith("@@")) continue;
    if (line.startsWith("-")) oldLines.push(line.slice(1));
    else if (line.startsWith("+")) newLines.push(line.slice(1));
    else if (line.startsWith(" ")) {
      oldLines.push(line.slice(1));
      newLines.push(line.slice(1));
    }
  }
  if (oldLines.length === 0) return undefined;
  const oldBlock = oldLines.join("\n");
  const newBlock = newLines.join("\n");
  if (!currentContent.includes(oldBlock)) return undefined;
  return currentContent.replace(oldBlock, newBlock);
}

async function readPatchBackup(backupPath: string): Promise<PatchBackupFile | undefined> {
  const text = await readFile(backupPath, "utf8").catch(() => undefined);
  if (text === undefined) return undefined;
  const parsed = JSON.parse(text) as unknown;
  if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as { readonly files?: unknown }).files)) return undefined;
  return parsed as PatchBackupFile;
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

interface ParsedShellCommand {
  readonly argv: readonly string[];
  readonly error?: string;
}

function parseShellCommand(command: string): ParsedShellCommand {
  if (/[\r\n]/.test(command)) return { argv: [], error: "shell_control_operator_denied" };
  if (/[;&|<>`]/.test(command) || command.includes("$(")) return { argv: [], error: "shell_control_operator_denied" };
  const argv: string[] = [];
  let current = "";
  let quote: "'" | "\"" | undefined;
  for (let index = 0; index < command.length; index += 1) {
    const character = command[index] ?? "";
    if (quote !== undefined) {
      if (character === quote) {
        quote = undefined;
      } else {
        current += character;
      }
      continue;
    }
    if (character === "'" || character === "\"") {
      quote = character;
      continue;
    }
    if (/\s/.test(character)) {
      if (current.length > 0) {
        argv.push(current);
        current = "";
      }
      continue;
    }
    current += character;
  }
  if (quote !== undefined) return { argv: [], error: "unterminated_shell_quote" };
  if (current.length > 0) argv.push(current);
  const executable = argv[0];
  if (executable !== undefined && !/^[A-Za-z0-9_.:-]+$/.test(executable)) return { argv: [], error: "shell_executable_denied" };
  return { argv };
}

function isCopyCommand(argv: readonly string[]): boolean {
  const executable = (argv[0] ?? "").toLowerCase();
  return executable === "cp" || executable === "copy";
}

function isEchoCommand(argv: readonly string[]): boolean {
  return (argv[0] ?? "").toLowerCase() === "echo";
}

function evaluateShellPolicy(policy: ShellPolicy, command: string): { readonly decision: "allow" | "ask" | "deny"; readonly reason: string } {
  if (policy.deny.some((pattern) => matchShellPattern(command, pattern))) return { decision: "deny", reason: "shell_policy_denied" };
  if (policy.allow.some((pattern) => matchShellPattern(command, pattern))) return { decision: "allow", reason: "shell_policy_allowed" };
  if (policy.ask.some((pattern) => matchShellPattern(command, pattern))) return { decision: "ask", reason: "shell_policy_requires_confirmation" };
  return { decision: policy.defaultDecision, reason: `shell_policy_default_${policy.defaultDecision}` };
}

function matchShellPattern(command: string, pattern: string): boolean {
  const expression = `^${pattern.split("*").map(escapeRegExp).join(".*")}$`;
  return new RegExp(expression).test(command);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function boundedTimeoutMs(value: unknown, policyTimeoutSeconds: number): number {
  const requested = Number.isInteger(value) ? value as number : policyTimeoutSeconds * 1000;
  return Math.max(1, Math.min(requested, policyTimeoutSeconds * 1000));
}

async function runProcess(input: { readonly executable: string; readonly args: readonly string[]; readonly cwd: string; readonly timeoutMs: number; readonly outputMaxBytes: number }): Promise<{ readonly ok: boolean; readonly exitCode: number | null; readonly stdout: string; readonly stderr: string; readonly timedOut: boolean; readonly truncated: boolean }> {
  return await new Promise((resolve) => {
    const child = spawn(input.executable, [...input.args], { cwd: input.cwd, shell: false, windowsHide: true, env: process.env });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let truncated = false;
    let timedOut = false;
    const collect = (chunks: Buffer[], currentBytes: number, chunk: Buffer): number => {
      if (currentBytes >= input.outputMaxBytes) {
        truncated = true;
        return currentBytes;
      }
      const remaining = input.outputMaxBytes - currentBytes;
      if (chunk.length > remaining) {
        chunks.push(chunk.subarray(0, remaining));
        truncated = true;
        return input.outputMaxBytes;
      }
      chunks.push(chunk);
      return currentBytes + chunk.length;
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, input.timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes = collect(stdoutChunks, stdoutBytes, chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderrBytes = collect(stderrChunks, stderrBytes, chunk);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, exitCode: null, stdout: "", stderr: error.message, timedOut, truncated });
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({
        ok: exitCode === 0 && !timedOut,
        exitCode,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        timedOut,
        truncated
      });
    });
  });
}
