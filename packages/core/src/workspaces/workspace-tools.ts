import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AgentRunRecord, JsonObject, RunTraceEvent, RunWorkspaceView, ShellPolicy, WorkspaceDiffFileSnapshot, WorkspaceDiffSnapshot, WorkspaceFileOperation, WorkspaceRecord } from "@crewbeelab/waggle-protocol";
import { applyPatch, parsePatch, type StructuredPatch } from "diff";
import type { WaggleRepositories } from "../storage/repositories.js";
import { matchWorkspaceGlob, validateWorkspacePath } from "./path-guard.js";
import { artifactMetadataForKind } from "./project-artifact-service.js";

export interface WorkspaceToolRepositories extends Pick<WaggleRepositories, "workspaces" | "runWorkspaceViews" | "workspaceDiffSnapshots" | "workspaceFileOperations" | "traceEvents"> {}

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

const maxDiffContentBytes = 128 * 1024;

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
    const artifactId = `artifact_${input.toolCallId}`;
    const media = artifactMetadataForKind(kind);
    await this.recordOperation(input, scope.workspace, "artifact", fileName, "allow", "workspace_artifact_created", undefined, afterHash, undefined, {
      artifactId,
      displayName: title,
      kind: media.kind,
      ...(media.mediaType === undefined ? {} : { mediaType: media.mediaType }),
      sizeBytes: Buffer.byteLength(content, "utf8"),
      revision: 1
    });
    return { artifactId, title, kind, path: fileName, uri: `file://${artifactPath}`, contentHash: afterHash };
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
      return {
        ok: false,
        command,
        exitCode: null,
        stdout: "",
        stderr: "",
        timedOut: false,
        truncated: false,
        error: "shell_invalid_cwd",
        reason: "Command working directory does not exist or is not a directory."
      };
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
    await this.recordOperation(input, scope.workspace, "shell", command, result.ok ? "allow" : "deny", result.error ?? "shell_command_executed");
    return {
      ok: result.ok,
      command,
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      timedOut: result.timedOut,
      truncated: result.truncated,
      ...(result.error === undefined ? {} : { error: result.error }),
      ...(result.reason === undefined ? {} : { reason: result.reason }),
      ...(result.systemCode === undefined ? {} : { systemCode: result.systemCode }),
      ...(result.signal === undefined ? {} : { signal: result.signal })
    };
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

    const diffId = `diff_${input.toolCallId}`;
    const existing = await this.#repositories.workspaceDiffSnapshots.get(diffId);
    if (existing !== undefined) {
      if (existing.patchHash !== hashString(patchText)) return { applied: false, denied: true, reason: "diff_snapshot_input_mismatch", diffRef: diffId };
      if (input.confirmationGrant !== undefined || scope.workspace.accessMode !== "staged_write") return this.applyDiffSnapshot(input, scope, existing);
      return stagedDiffResult(existing);
    }

    const parsed = parseWorkspacePatch(patchText);
    if (parsed.error !== undefined) return {
      error: parsed.error,
      formatHint: "Prefer *** Begin Patch with *** Update File: path, *** Add File: path, or *** Delete File: path sections; unified diff is also accepted when hunk counts are exact."
    };
    if (parsed.sections.length === 0) return {
      error: "empty_patch",
      formatHint: "A structured patch needs at least one *** Update File: path, *** Add File: path, or *** Delete File: path section."
    };

    const backupRecords: PatchBackupRecord[] = [];
    const files: WorkspaceDiffFileSnapshot[] = [];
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
      const unavailable = diffContentUnavailable(before, scope.workspace.policy.maxFileBytes);
      if (unavailable !== undefined) {
        files.push(unavailableDiffFile(section, decision.relativePath, before, unavailable));
        continue;
      }
      const currentContent = before?.toString("utf8") ?? "";
      const patchedContent = section.unifiedPatch === undefined
        ? section.kind === "add" ? section.content : applyWorkspaceUpdatePatch(currentContent, section.lines)
        : applyPatch(currentContent, section.unifiedPatch, { fuzzFactor: 0 });
      if (patchedContent === undefined || patchedContent === false) {
        await this.recordOperation(input, scope.workspace, "patch", decision.relativePath, "deny", "patch_context_not_found");
        return { applied: false, denied: true, path: decision.relativePath, reason: "patch_context_not_found" };
      }
      const nextContent = patchedContent;
      backupRecords.push({
        path: decision.relativePath,
        existed: before !== undefined,
        ...(before === undefined ? {} : { contentBase64: before.toString("base64"), beforeHash: hashBuffer(before) })
      });
      files.push(createReviewableDiffFile(decision.relativePath, before, nextContent));
    }

    await mkdir(view.patchDir, { recursive: true });
    const patchRef = path.join(view.patchDir, `${input.toolCallId}.patch`);
    const backupRef = path.join(view.patchDir, `${input.toolCallId}.backup.json`);
    await writeFile(patchRef, patchText, "utf8");
    await writeFile(backupRef, JSON.stringify({ toolCallId: input.toolCallId, files: backupRecords }, null, 2), "utf8");
    const snapshot = await this.persistDiffSnapshot(input, scope.workspace, "patch", files, patchText);
    if (!snapshot.contentAvailable) {
      await this.recordDiffOperation(input, scope.workspace, snapshot, "deny", "workspace_patch_diff_unavailable");
      return { applied: false, denied: true, reason: "workspace_patch_diff_unavailable", changedFiles: snapshot.files.map((file) => file.path), diffRef: diffId, backupRef, staged: false };
    }
    if (scope.workspace.accessMode === "staged_write" && input.confirmationGrant === undefined) {
      await this.recordDiffOperation(input, scope.workspace, snapshot, "ask", "workspace_patch_staged_for_review");
      return stagedDiffResult(snapshot, backupRef);
    }
    return this.applyDiffSnapshot(input, scope, snapshot, backupRef);
  }

  private async persistDiffSnapshot(input: ExecuteWorkspaceToolInput, workspace: WorkspaceRecord, operation: "patch" | "revert", files: readonly WorkspaceDiffFileSnapshot[], source: string): Promise<WorkspaceDiffSnapshot> {
    const diffId = `diff_${input.toolCallId}`;
    const existing = await this.#repositories.workspaceDiffSnapshots.get(diffId);
    if (existing !== undefined) return existing;
    const snapshot: WorkspaceDiffSnapshot = {
      id: diffId,
      diffId,
      projectId: workspace.projectId,
      workspaceId: workspace.id,
      runId: input.run.id,
      toolCallId: input.toolCallId,
      workspaceOperationId: `wfo_${input.toolCallId}_${operation}`,
      operation,
      files,
      additions: files.reduce((total, file) => total + file.additions, 0),
      deletions: files.reduce((total, file) => total + file.deletions, 0),
      contentAvailable: files.length > 0 && files.every((file) => file.contentAvailability === "available"),
      patchHash: hashString(source),
      createdAt: this.#now()
    };
    await this.#repositories.workspaceDiffSnapshots.create(snapshot);
    await this.appendDiffCreatedTrace(snapshot);
    return snapshot;
  }

  private async appendDiffCreatedTrace(snapshot: WorkspaceDiffSnapshot): Promise<void> {
    const id = `trace_${snapshot.runId}_diff_${snapshot.toolCallId}`;
    if (await this.#repositories.traceEvents.get(id) !== undefined) return;
    await this.#repositories.traceEvents.append({
      id,
      runId: snapshot.runId,
      timestamp: snapshot.createdAt,
      type: "diff.created",
      actor: "tool",
      payload: diffSnapshotSummary(snapshot),
      redactionLevel: "partial"
    });
  }

  private async recordDiffOperation(input: ExecuteWorkspaceToolInput, workspace: WorkspaceRecord, snapshot: WorkspaceDiffSnapshot, decision: WorkspaceFileOperation["decision"], reason: string): Promise<void> {
    const operation: WorkspaceFileOperation = {
      id: snapshot.workspaceOperationId,
      projectId: workspace.projectId,
      workspaceId: workspace.id,
      runId: input.run.id,
      toolCallId: input.toolCallId,
      operation: snapshot.operation,
      path: snapshot.files.map((file) => file.path).join(","),
      decision,
      reason,
      diffRef: snapshot.diffId,
      afterHash: snapshot.patchHash,
      createdAt: snapshot.createdAt
    };
    await this.#repositories.workspaceFileOperations.upsert(operation);
    await this.appendWorkspaceOperationTrace(operation);
  }

  private async applyDiffSnapshot(input: ExecuteWorkspaceToolInput, scope: ResolvedWorkspaceScope, snapshot: WorkspaceDiffSnapshot, backupRef?: string): Promise<JsonObject> {
    if (!snapshot.contentAvailable) return { applied: false, denied: true, reason: "diff_content_unavailable", diffRef: snapshot.diffId };
    const targets: Array<{ readonly absolutePath: string; readonly file: WorkspaceDiffFileSnapshot }> = [];
    for (const file of snapshot.files) {
      const operation = file.afterExists ? "write" : "delete";
      const decision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: file.path, operation });
      if (decision.decision !== "allow" || decision.absolutePath === undefined) return { applied: false, denied: true, reason: decision.reason, path: file.path, diffRef: snapshot.diffId };
      const current = await readFile(decision.absolutePath).catch(() => undefined);
      const currentHash = current === undefined ? undefined : hashBuffer(current);
      if ((current !== undefined) !== file.beforeExists || currentHash !== file.beforeHash) {
        return { applied: false, denied: true, reason: "workspace_changed_since_diff_review", path: file.path, diffRef: snapshot.diffId };
      }
      targets.push({ absolutePath: decision.absolutePath, file });
    }
    for (const target of targets) {
      if (!target.file.afterExists) {
        await unlink(target.absolutePath).catch(() => undefined);
        continue;
      }
      await mkdir(path.dirname(target.absolutePath), { recursive: true });
      await writeFile(target.absolutePath, target.file.afterContent ?? "", "utf8");
    }
    await this.recordDiffOperation(input, scope.workspace, snapshot, "allow", snapshot.operation === "patch" ? "workspace_patch_applied_after_review" : "workspace_patch_reverted_after_review");
    return {
      applied: snapshot.operation === "patch",
      reverted: snapshot.operation === "revert",
      changedFiles: snapshot.files.map((file) => file.path),
      ...(snapshot.operation === "revert" ? { revertedFiles: snapshot.files.map((file) => file.path) } : {}),
      diffRef: snapshot.diffId,
      ...(backupRef === undefined ? {} : { backupRef }),
      staged: false
    };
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
    const diffId = `diff_${input.toolCallId}`;
    const existing = await this.#repositories.workspaceDiffSnapshots.get(diffId);
    if (existing !== undefined) {
      if (input.confirmationGrant !== undefined || scope.workspace.accessMode !== "staged_write") return this.applyDiffSnapshot(input, scope, existing);
      return stagedDiffResult(existing);
    }
    const patchOperations = (await this.#repositories.workspaceFileOperations.list())
      .filter((operation) => operation.runId === input.run.id && operation.operation === "patch" && operation.decision === "allow")
      .reverse();
    const targets = new Map<string, PatchBackupRecord>();
    for (const operation of patchOperations) {
      const backup = await readPatchBackup(path.join(view.patchDir, `${operation.toolCallId}.backup.json`));
      if (backup === undefined) continue;
      for (const file of backup.files) targets.set(file.path, file);
    }
    if (targets.size === 0) return { reverted: true, revertedFiles: [] };
    const files: WorkspaceDiffFileSnapshot[] = [];
    for (const target of targets.values()) {
      const decision = validateWorkspacePath({ workspace: scope.workspace, policy: scope.workspace.policy, userPath: target.path, operation: target.existed ? "write" : "delete" });
      if (decision.decision !== "allow" || decision.absolutePath === undefined || decision.relativePath === undefined) {
        await this.recordOperation(input, scope.workspace, "revert", target.path, decision.decision, decision.reason);
        return { reverted: false, denied: true, path: target.path, reason: decision.reason };
      }
      const before = await readFile(decision.absolutePath).catch(() => undefined);
      const after = target.existed ? Buffer.from(target.contentBase64 ?? "", "base64") : undefined;
      const unavailable = diffContentUnavailable(before, scope.workspace.policy.maxFileBytes) ?? diffContentUnavailable(after, scope.workspace.policy.maxFileBytes);
      files.push(unavailable === undefined
        ? createReviewableContentDiffFile(decision.relativePath, before, after)
        : unavailableContentDiffFile(decision.relativePath, before, after, unavailable));
    }
    const source = JSON.stringify([...targets.values()].map((target) => ({ path: target.path, existed: target.existed, beforeHash: target.beforeHash })));
    const snapshot = await this.persistDiffSnapshot(input, scope.workspace, "revert", files, source);
    if (!snapshot.contentAvailable) {
      await this.recordDiffOperation(input, scope.workspace, snapshot, "deny", "workspace_revert_diff_unavailable");
      return { reverted: false, denied: true, reason: "workspace_revert_diff_unavailable", revertedFiles: [], diffRef: diffId };
    }
    if (scope.workspace.accessMode === "staged_write" && input.confirmationGrant === undefined) {
      await this.recordDiffOperation(input, scope.workspace, snapshot, "ask", "workspace_revert_staged_for_review");
      return stagedDiffResult(snapshot);
    }
    return this.applyDiffSnapshot(input, scope, snapshot);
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

  private async recordOperation(input: ExecuteWorkspaceToolInput, workspace: WorkspaceRecord, operation: WorkspaceFileOperation["operation"], targetPath: string | undefined, decision: WorkspaceFileOperation["decision"], reason: string, beforeHash?: string, afterHash?: string, diffRef?: string, artifact?: { readonly artifactId: string; readonly displayName: string; readonly kind: NonNullable<WorkspaceFileOperation["artifactKind"]>; readonly mediaType?: string; readonly sizeBytes: number; readonly revision: number }): Promise<void> {
    const record: WorkspaceFileOperation = {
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
      ...(artifact === undefined ? {} : {
        artifactId: artifact.artifactId,
        artifactDisplayName: artifact.displayName,
        artifactKind: artifact.kind,
        ...(artifact.mediaType === undefined ? {} : { artifactMediaType: artifact.mediaType }),
        artifactSizeBytes: artifact.sizeBytes,
        artifactRevision: artifact.revision
      }),
      createdAt: this.#now()
    };
    await this.#repositories.workspaceFileOperations.create(record);
    await this.appendWorkspaceOperationTrace(record);
  }

  private async appendWorkspaceOperationTrace(operation: WorkspaceFileOperation): Promise<void> {
    await this.#repositories.traceEvents.append({
      id: `workspace_operation_${operation.id}`,
      runId: operation.runId,
      timestamp: operation.createdAt,
      type: "workspace.operation.recorded",
      actor: "tool",
      payload: {
        workspaceOperationId: operation.id,
        toolCallId: operation.toolCallId,
        operation: operation.operation === "artifact" ? "artifact_create" : operation.operation,
        ...(operation.path === undefined || operation.operation === "shell" ? {} : { path: operation.path }),
        status: operation.decision === "allow" ? (operation.operation === "patch" ? "applied" : "recorded") : "failed",
        reason: operation.reason,
        ...(operation.diffRef === undefined ? {} : { diffId: operation.diffRef, diffRef: { diffId: operation.diffRef } })
      },
      redactionLevel: "partial"
    });
  }
}

type WorkspacePatchSection =
  | { readonly kind: "add"; readonly path: string; readonly content: string; readonly lines: readonly string[]; readonly unifiedPatch?: StructuredPatch }
  | { readonly kind: "update"; readonly path: string; readonly lines: readonly string[]; readonly unifiedPatch?: StructuredPatch }
  | { readonly kind: "delete"; readonly path: string; readonly lines: readonly string[]; readonly unifiedPatch?: StructuredPatch };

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

type DiffUnavailable = "binary_unavailable" | "oversized_unavailable";

function stagedDiffResult(snapshot: WorkspaceDiffSnapshot, backupRef?: string): JsonObject {
  return {
    applied: false,
    reverted: false,
    staged: true,
    requiresConfirmation: true,
    confirmationKind: "file_modification",
    requiredReview: "diff",
    reason: `${snapshot.operation}_confirmation_required`,
    changedFiles: snapshot.files.map((file) => file.path),
    diffRef: snapshot.diffId,
    ...(backupRef === undefined ? {} : { backupRef })
  };
}

function diffSnapshotSummary(snapshot: WorkspaceDiffSnapshot): JsonObject {
  return {
    diffId: snapshot.diffId,
    toolCallId: snapshot.toolCallId,
    workspaceOperationId: snapshot.workspaceOperationId,
    operation: snapshot.operation,
    changedFiles: snapshot.files.map((file) => ({
      path: file.path,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      contentAvailability: file.contentAvailability,
      redacted: file.redacted,
      binary: file.binary,
      truncated: file.truncated,
      beforeHash: file.beforeHash ?? null,
      afterHash: file.afterHash ?? null,
      ...(file.unavailableReason === undefined ? {} : { unavailableReason: file.unavailableReason })
    })),
    additions: snapshot.additions,
    deletions: snapshot.deletions,
    contentAvailable: snapshot.contentAvailable,
    snapshotHash: snapshot.patchHash,
    diffSummary: `${snapshot.files.length} file(s) changed, +${snapshot.additions}/-${snapshot.deletions}`
  };
}

function diffContentUnavailable(content: Buffer | undefined, maxFileBytes: number): DiffUnavailable | undefined {
  if (content === undefined) return undefined;
  if (content.includes(0)) return "binary_unavailable";
  if (content.byteLength > Math.min(maxFileBytes, maxDiffContentBytes)) return "oversized_unavailable";
  return undefined;
}

function unavailableDiffFile(section: WorkspacePatchSection, relativePath: string, before: Buffer | undefined, availability: DiffUnavailable): WorkspaceDiffFileSnapshot {
  const counts = patchLineCounts(section);
  return {
    path: relativePath,
    status: section.kind === "add" ? "added" : section.kind === "delete" ? "deleted" : "modified",
    additions: counts.additions,
    deletions: counts.deletions,
    beforeExists: before !== undefined,
    afterExists: section.kind !== "delete",
    ...(before === undefined ? {} : { beforeHash: hashBuffer(before) }),
    contentAvailability: availability,
    redacted: false,
    binary: availability === "binary_unavailable",
    truncated: availability === "oversized_unavailable",
    unavailableReason: availability === "binary_unavailable" ? "binary_diff_unavailable" : "diff_content_too_large"
  };
}

function unavailableContentDiffFile(relativePath: string, before: Buffer | undefined, after: Buffer | undefined, availability: DiffUnavailable): WorkspaceDiffFileSnapshot {
  return {
    path: relativePath,
    status: before === undefined ? "added" : after === undefined ? "deleted" : "modified",
    additions: 0,
    deletions: 0,
    beforeExists: before !== undefined,
    afterExists: after !== undefined,
    ...(before === undefined ? {} : { beforeHash: hashBuffer(before) }),
    ...(after === undefined ? {} : { afterHash: hashBuffer(after) }),
    contentAvailability: availability,
    redacted: false,
    binary: availability === "binary_unavailable",
    truncated: availability === "oversized_unavailable",
    unavailableReason: availability === "binary_unavailable" ? "binary_diff_unavailable" : "diff_content_too_large"
  };
}

function createReviewableDiffFile(relativePath: string, before: Buffer | undefined, nextContent: string): WorkspaceDiffFileSnapshot {
  return createReviewableContentDiffFile(relativePath, before, Buffer.from(nextContent, "utf8"));
}

function createReviewableContentDiffFile(relativePath: string, before: Buffer | undefined, after: Buffer | undefined): WorkspaceDiffFileSnapshot {
  const beforeContent = before?.toString("utf8");
  const afterContent = after?.toString("utf8");
  const counts = changedLineCounts(beforeContent, afterContent);
  return {
    path: relativePath,
    status: before === undefined ? "added" : after === undefined ? "deleted" : "modified",
    additions: counts.additions,
    deletions: counts.deletions,
    beforeExists: before !== undefined,
    afterExists: after !== undefined,
    ...(before === undefined ? {} : { beforeHash: hashBuffer(before), beforeContent: beforeContent ?? "" }),
    ...(after === undefined ? {} : { afterHash: hashBuffer(after), afterContent: afterContent ?? "" }),
    contentAvailability: "available",
    redacted: false,
    binary: false,
    truncated: false
  };
}

function patchLineCounts(section: WorkspacePatchSection): { readonly additions: number; readonly deletions: number } {
  if (section.kind === "add") return { additions: contentLines(section.content).length, deletions: 0 };
  return {
    additions: section.lines.filter((line) => line.startsWith("+")).length,
    deletions: section.lines.filter((line) => line.startsWith("-")).length
  };
}

function changedLineCounts(before: string | undefined, after: string | undefined): { readonly additions: number; readonly deletions: number } {
  const beforeLines = contentLines(before);
  const afterLines = contentLines(after);
  let prefix = 0;
  while (prefix < beforeLines.length && prefix < afterLines.length && beforeLines[prefix] === afterLines[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < beforeLines.length - prefix && suffix < afterLines.length - prefix && beforeLines[beforeLines.length - 1 - suffix] === afterLines[afterLines.length - 1 - suffix]) suffix += 1;
  return { additions: afterLines.length - prefix - suffix, deletions: beforeLines.length - prefix - suffix };
}

function contentLines(content: string | undefined): readonly string[] {
  if (content === undefined || content.length === 0) return [];
  return content.split(/\r?\n/);
}

function parseWorkspacePatch(patchText: string): ParseWorkspacePatchResult {
  if (!patchText.includes("*** Begin Patch") && !patchText.includes("*** Add File:") && !patchText.includes("*** Update File:") && !patchText.includes("*** Delete File:")) {
    return parseUnifiedWorkspacePatch(patchText);
  }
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
    const addMatch = /^\*\*\* Add File(?::)?\s+(.+)$/.exec(line);
    const updateMatch = /^\*\*\* Update File(?::)?\s+(.+)$/.exec(line);
    const deleteMatch = /^\*\*\* Delete File(?::)?\s+(.+)$/.exec(line);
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

function parseUnifiedWorkspacePatch(patchText: string): ParseWorkspacePatchResult {
  let patches: readonly StructuredPatch[];
  try {
    patches = parsePatch(patchText);
  } catch {
    return { sections: [], error: "invalid_unified_diff" };
  }
  if (patches.length === 0) return { sections: [], error: "empty_patch" };
  const sections: WorkspacePatchSection[] = [];
  for (const patch of patches) {
    const oldPath = normalizeUnifiedDiffPath(patch.oldFileName);
    const newPath = normalizeUnifiedDiffPath(patch.newFileName);
    const kind = oldPath === undefined ? "add" : newPath === undefined ? "delete" : "update";
    const sectionPath = kind === "delete" ? oldPath : newPath;
    if (sectionPath === undefined) return { sections, error: "empty_section_path" };
    if (kind === "update" && oldPath !== newPath) return { sections, error: "patch_rename_unsupported" };
    if (patch.hunks.length === 0 || !patch.hunks.some((hunk) => hunk.lines.some((line) => line.startsWith("+") || line.startsWith("-")))) {
      return { sections, error: "empty_patch" };
    }
    const lines = patch.hunks.flatMap((hunk) => [`@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`, ...hunk.lines]);
    if (kind === "add") sections.push({ kind, path: sectionPath, content: "", lines, unifiedPatch: patch });
    else sections.push({ kind, path: sectionPath, lines, unifiedPatch: patch });
  }
  return { sections };
}

function normalizeUnifiedDiffPath(fileName: string): string | undefined {
  const trimmed = fileName.trim();
  if (trimmed === "/dev/null") return undefined;
  return trimmed.replace(/^[ab]\//, "");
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
  if (kind === "csv") return "csv";
  if (kind === "html" || kind === "htm") return "html";
  if (kind === "svg") return "svg";
  if (kind === "pdf") return "pdf";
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

interface ProcessResult {
  readonly ok: boolean;
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly truncated: boolean;
  readonly error?: "shell_spawn_failed" | "shell_command_nonzero_exit" | "shell_command_timed_out" | "shell_command_signaled";
  readonly reason?: string;
  readonly systemCode?: string;
  readonly signal?: string;
}

async function runProcess(input: { readonly executable: string; readonly args: readonly string[]; readonly cwd: string; readonly timeoutMs: number; readonly outputMaxBytes: number }): Promise<ProcessResult> {
  return await new Promise((resolve) => {
    const child = spawn(input.executable, [...input.args], { cwd: input.cwd, shell: false, windowsHide: true, env: process.env });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let truncated = false;
    let timedOut = false;
    let settled = false;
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
    const complete = (result: ProcessResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes = collect(stdoutChunks, stdoutBytes, chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderrBytes = collect(stderrChunks, stderrBytes, chunk);
    });
    child.on("error", (error) => {
      const systemCode = safeProcessToken((error as NodeJS.ErrnoException).code);
      const reason = systemCode === undefined ? "Unable to start command." : `Unable to start command (${systemCode}).`;
      complete({ ok: false, exitCode: null, stdout: "", stderr: reason, timedOut, truncated, error: "shell_spawn_failed", reason, ...(systemCode === undefined ? {} : { systemCode }) });
    });
    child.on("close", (exitCode, rawSignal) => {
      const signal = safeProcessToken(rawSignal ?? undefined);
      const error = timedOut
        ? "shell_command_timed_out"
        : signal !== undefined
          ? "shell_command_signaled"
          : exitCode === 0
            ? undefined
            : "shell_command_nonzero_exit";
      const reason = error === "shell_command_timed_out"
        ? `Command timed out after ${input.timeoutMs} ms.`
        : error === "shell_command_signaled"
          ? `Command terminated by signal ${signal}.`
          : error === "shell_command_nonzero_exit"
            ? `Command exited with code ${exitCode ?? "unknown"}.`
            : undefined;
      complete({
        ok: error === undefined,
        exitCode,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        timedOut,
        truncated,
        ...(error === undefined ? {} : { error }),
        ...(reason === undefined ? {} : { reason }),
        ...(signal === undefined ? {} : { signal })
      });
    });
  });
}

function safeProcessToken(value: string | undefined): string | undefined {
  return value !== undefined && /^[A-Z0-9_]+$/u.test(value) ? value.slice(0, 64) : undefined;
}
