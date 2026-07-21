import type { JsonObject } from "./json.js";

export type WorkspaceRole = "project_home" | "artifact_space" | "memory_space" | "scratch" | "sandbox_overlay";

export type WorkspaceBackend = "local_fs" | "remote_fs" | "object_store" | "product_api" | "logical";

export type WorkspaceAccessMode = "read_only" | "read_write" | "staged_write";

export interface ShellPolicy {
  readonly defaultDecision: "deny" | "ask" | "allow";
  readonly allow: readonly string[];
  readonly ask: readonly string[];
  readonly deny: readonly string[];
  readonly timeoutSeconds: number;
  readonly outputMaxBytes: number;
}

export interface NetworkPolicy {
  readonly defaultDecision: "deny" | "ask" | "allow";
  readonly allowlist: readonly string[];
}

export interface WorkspacePolicy {
  readonly readableGlobs: readonly string[];
  readonly writableGlobs: readonly string[];
  readonly deniedGlobs: readonly string[];
  readonly secretGlobs: readonly string[];
  readonly ignoreGlobs: readonly string[];
  readonly externalDirectory: "deny" | "ask" | "allow";
  readonly stagedWriteRequired: boolean;
  readonly maxFileBytes: number;
  readonly maxSearchResults: number;
  readonly maxPatchBytes: number;
  readonly shell: ShellPolicy;
  readonly network: NetworkPolicy;
}

export const defaultWorkspacePolicy: WorkspacePolicy = {
  readableGlobs: ["**/*"],
  writableGlobs: ["**/*"],
  deniedGlobs: [".git/**", "node_modules/**", "dist/**", "build/**"],
  secretGlobs: [".env", ".env.*", "*.pem", "*.key", "**/secrets/**"],
  ignoreGlobs: ["node_modules/**", ".git/**", "dist/**", "build/**", ".waggle/**"],
  externalDirectory: "deny",
  stagedWriteRequired: true,
  maxFileBytes: 256_000,
  maxSearchResults: 200,
  maxPatchBytes: 128_000,
  shell: {
    defaultDecision: "deny",
    allow: ["echo *", "git status *", "git diff *"],
    ask: ["npm test *", "pnpm test *", "pytest *"],
    deny: ["rm -rf *", "git push *", "curl * | sh", "sudo *"],
    timeoutSeconds: 60,
    outputMaxBytes: 64_000
  },
  network: {
    defaultDecision: "deny",
    allowlist: []
  }
};

export interface GitWorkspaceMetadata {
  readonly repoRoot?: string;
  readonly branch?: string;
  readonly commit?: string;
  readonly dirty?: boolean;
  readonly headRef?: string;
}

export interface WorkspaceRecord {
  readonly id: string;
  readonly projectId: string;
  readonly role: WorkspaceRole;
  readonly backend: WorkspaceBackend;
  readonly rootUri: string;
  readonly rootPath?: string;
  readonly canonicalRoot?: string;
  readonly stateRoot: string;
  readonly lifecycle: "persistent" | "session" | "run" | "ephemeral";
  readonly accessMode: WorkspaceAccessMode;
  readonly status: "active" | "locked" | "archived" | "deleted";
  readonly policy: WorkspacePolicy;
  readonly metadata?: {
    readonly os?: "darwin" | "linux" | "windows";
    readonly git?: GitWorkspaceMetadata;
    readonly createdByRunId?: string;
    readonly extra?: JsonObject;
  };
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RunWorkspaceView {
  readonly id: string;
  readonly runId: string;
  readonly projectId: string;
  readonly workspaceId: string;
  readonly rootUri: string;
  readonly rootPath?: string;
  readonly canonicalRoot?: string;
  readonly cwdUri: string;
  readonly runDir: string;
  readonly scratchDir: string;
  readonly artifactDir: string;
  readonly patchDir: string;
  readonly contextDir: string;
  readonly snapshotRef?: string;
  readonly accessMode: WorkspaceAccessMode;
  readonly overlayMode: "none" | "staged_patch" | "git_worktree" | "sandbox_overlay";
  readonly policyHash: string;
  readonly createdAt: string;
}

export interface WorkspaceSnapshot {
  readonly id: string;
  readonly projectId: string;
  readonly workspaceId: string;
  readonly runId: string;
  readonly strategy: "git_head" | "touched_files" | "manifest_hash";
  readonly gitHead?: string;
  readonly dirtyHash?: string;
  readonly touchedFilesBefore?: readonly TouchedFileBefore[];
  readonly createdAt: string;
}

export interface TouchedFileBefore {
  readonly path: string;
  readonly existed: boolean;
  readonly contentHash?: string;
  readonly backupRef?: string;
}

export interface WorkspaceFileOperation {
  readonly id: string;
  readonly projectId: string;
  readonly workspaceId: string;
  readonly runId: string;
  readonly toolCallId: string;
  readonly operation: "tree" | "read" | "search" | "glob" | "patch" | "write" | "delete" | "shell" | "artifact" | "diff" | "revert";
  readonly path?: string;
  readonly decision: "allow" | "ask" | "deny";
  readonly reason: string;
  readonly beforeHash?: string;
  readonly afterHash?: string;
  readonly diffRef?: string;
  readonly artifactId?: string;
  readonly artifactDisplayName?: string;
  readonly artifactKind?: "document" | "data" | "image" | "archive" | "binary" | "unknown";
  readonly artifactMediaType?: string;
  readonly artifactSizeBytes?: number;
  readonly artifactRevision?: number;
  readonly createdAt: string;
}

export type WorkspaceDiffContentAvailability = "available" | "redacted" | "binary_unavailable" | "oversized_unavailable";

export interface WorkspaceDiffFileSnapshot {
  readonly path: string;
  readonly status: "added" | "modified" | "deleted" | "renamed";
  readonly additions: number;
  readonly deletions: number;
  readonly beforeExists: boolean;
  readonly afterExists: boolean;
  readonly beforeHash?: string;
  readonly afterHash?: string;
  readonly contentAvailability: WorkspaceDiffContentAvailability;
  readonly redacted: boolean;
  readonly binary: boolean;
  readonly truncated: boolean;
  readonly unavailableReason?: string;
  readonly beforeContent?: string;
  readonly afterContent?: string;
  readonly unifiedDiff?: string;
}

export interface WorkspaceDiffSnapshot {
  readonly id: string;
  readonly diffId: string;
  readonly projectId: string;
  readonly workspaceId: string;
  readonly runId: string;
  readonly toolCallId: string;
  readonly workspaceOperationId: string;
  readonly operation: "patch" | "revert";
  readonly files: readonly WorkspaceDiffFileSnapshot[];
  readonly additions: number;
  readonly deletions: number;
  readonly contentAvailable: boolean;
  readonly patchHash: string;
  readonly createdAt: string;
}
