import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import type {
  ProjectArtifactContentPurpose,
  ProjectArtifactContentResponse,
  ProjectArtifactKind,
  ProjectArtifactPreviewPolicy,
  ProjectArtifactsResponse,
  ProjectArtifactView,
  RunWorkspaceView,
  WorkspaceFileOperation
} from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";

export const PROJECT_ARTIFACT_LIST_DEFAULT_LIMIT = 100;
export const PROJECT_ARTIFACT_LIST_MAX_LIMIT = 500;
export const PROJECT_ARTIFACT_PREVIEW_MAX_BYTES = 256 * 1024;
export const PROJECT_ARTIFACT_DOWNLOAD_MAX_CHUNK_BYTES = 4 * 1024 * 1024;

export interface ProjectArtifactServiceOptions {
  readonly repositories: Pick<WaggleRepositories, "projects" | "agentSessions" | "agentRuns" | "agentPackages" | "workspaceFileOperations" | "runWorkspaceViews">;
}

export interface ListProjectArtifactsInput {
  readonly projectId: string;
  readonly actorRef?: string;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface ReadProjectArtifactContentInput {
  readonly projectId: string;
  readonly artifactId: string;
  readonly actorRef: string;
  readonly purpose: ProjectArtifactContentPurpose;
  readonly offset?: number;
  readonly maxBytes?: number;
}

export type ProjectArtifactServiceResult<T> =
  | { readonly status: "ok"; readonly value: T }
  | { readonly status: "error"; readonly statusCode: 400 | 403 | 404 | 409 | 410 | 413 | 415 | 416 | 503; readonly error: string; readonly reason?: string };

interface ArtifactMediaMetadata {
  readonly kind: ProjectArtifactKind;
  readonly mediaType?: string;
}

interface ResolvedArtifactFile {
  readonly absolutePath: string;
  readonly sizeBytes: number;
}

export class ProjectArtifactService {
  readonly #repositories: ProjectArtifactServiceOptions["repositories"];

  constructor(options: ProjectArtifactServiceOptions) {
    this.#repositories = options.repositories;
  }

  async list(input: ListProjectArtifactsInput): Promise<ProjectArtifactServiceResult<ProjectArtifactsResponse>> {
    const scope = await this.resolveProjectScope(input.projectId, input.actorRef);
    if (scope.status === "error") return scope;
    const limit = input.limit ?? PROJECT_ARTIFACT_LIST_DEFAULT_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > PROJECT_ARTIFACT_LIST_MAX_LIMIT) {
      return { status: "error", statusCode: 400, error: "invalid_artifact_request", reason: "limit_out_of_range" };
    }

    const [operations, runs, manifests, views] = await Promise.all([
      this.#repositories.workspaceFileOperations.list(),
      this.#repositories.agentRuns.list(),
      this.#repositories.agentPackages.list(),
      this.#repositories.runWorkspaceViews.list()
    ]);
    const runsById = new Map(runs.map((run) => [run.id, run]));
    const manifestsByRef = new Map(manifests.map((manifest) => [`${manifest.packageId}@${manifest.version}`, manifest]));
    const viewsByRunId = new Map(views.map((view) => [view.runId, view]));
    const artifactOperations = operations
      .filter((operation) => operation.projectId === input.projectId && operation.operation === "artifact" && operation.decision === "allow" && operation.path !== undefined)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || artifactIdForOperation(right).localeCompare(artifactIdForOperation(left)));

    const cursorOffset = decodeArtifactCursor(input.cursor, input.projectId, input.actorRef, artifactOperations);
    if (cursorOffset.status === "error") return cursorOffset;
    const pageOperations = artifactOperations.slice(cursorOffset.value, cursorOffset.value + limit);
    const artifacts = await Promise.all(pageOperations.map(async (operation): Promise<ProjectArtifactView> => {
      const artifactId = artifactIdForOperation(operation);
      const run = runsById.get(operation.runId);
      const view = viewsByRunId.get(operation.runId);
      const file = view === undefined ? { status: "unavailable" as const } : await resolveArtifactFile(view, operation.path ?? "");
      const media = artifactMediaMetadata(operation.artifactKind, operation.artifactMediaType, operation.path ?? "");
      const preview = previewPolicy(media.mediaType, file.status === "available");
      const packageRef = run?.packageRef;
      const manifest = packageRef === undefined ? undefined : manifestsByRef.get(`${packageRef.id}@${packageRef.version}`);
      const status: ProjectArtifactView["status"] = file.status === "available" ? "available" : file.status;
      return {
        artifactId,
        projectId: operation.projectId,
        runId: operation.runId,
        toolCallId: operation.toolCallId,
        path: operation.path ?? "artifact",
        displayName: operation.artifactDisplayName ?? path.basename(operation.path ?? "artifact"),
        kind: media.kind,
        ...(media.mediaType === undefined ? {} : { mediaType: media.mediaType }),
        ...(file.status === "available" ? { sizeBytes: file.value.sizeBytes } : operation.artifactSizeBytes === undefined ? {} : { sizeBytes: operation.artifactSizeBytes }),
        revision: operation.artifactRevision ?? 1,
        status,
        preview,
        download: { available: status === "available", maxChunkBytes: PROJECT_ARTIFACT_DOWNLOAD_MAX_CHUNK_BYTES },
        provenance: {
          ...(packageRef === undefined ? {} : {
            agentPackage: {
              id: packageRef.id,
              version: packageRef.version,
              ...(manifest?.displayName === undefined ? {} : { displayName: manifest.displayName }),
              ...(run?.resolvedAgentId === undefined ? {} : { agentId: run.resolvedAgentId })
            }
          }),
          runSummary: {
            status: run?.status ?? "failed",
            createdAt: run?.createdAt ?? operation.createdAt,
            ...(run?.completedAt === undefined ? {} : { completedAt: run.completedAt })
          },
          runRef: { runId: operation.runId },
          toolCallRef: { runId: operation.runId, toolCallId: operation.toolCallId },
          evidenceRef: { runId: operation.runId, artifactId },
          ...(operation.diffRef === undefined ? {} : { diffRef: { runId: operation.runId, diffId: operation.diffRef } })
        },
        ...(packageRef === undefined ? {} : { packageRef }),
        ...(operation.afterHash === undefined ? {} : { contentHash: operation.afterHash }),
        createdAt: operation.createdAt
      };
    }));

    const nextOffset = cursorOffset.value + pageOperations.length;
    const truncated = nextOffset < artifactOperations.length;
    const last = pageOperations.at(-1);
    return {
      status: "ok",
      value: {
        projectId: input.projectId,
        artifacts,
        truncated,
        ...(truncated && last !== undefined ? { nextCursor: encodeArtifactCursor(input.projectId, input.actorRef, last) } : {})
      }
    };
  }

  async read(input: ReadProjectArtifactContentInput): Promise<ProjectArtifactServiceResult<ProjectArtifactContentResponse>> {
    const scope = await this.resolveProjectScope(input.projectId, input.actorRef);
    if (scope.status === "error") return scope;
    const operations = await this.#repositories.workspaceFileOperations.list();
    const operation = operations.find((candidate) => candidate.projectId === input.projectId && candidate.operation === "artifact" && candidate.decision === "allow" && artifactIdForOperation(candidate) === input.artifactId);
    if (operation === undefined || operation.path === undefined) return { status: "error", statusCode: 404, error: "artifact_not_found" };
    const run = await this.#repositories.agentRuns.get(operation.runId);
    if (run === undefined || run.projectId !== input.projectId || run.workspaceViewId === undefined) return { status: "error", statusCode: 410, error: "artifact_gone", reason: "artifact_run_or_workspace_view_unavailable" };
    const view = await this.#repositories.runWorkspaceViews.get(run.workspaceViewId);
    if (view === undefined || view.projectId !== input.projectId || view.runId !== run.id) return { status: "error", statusCode: 410, error: "artifact_gone", reason: "artifact_workspace_view_unavailable" };
    const file = await resolveArtifactFile(view, operation.path);
    if (file.status !== "available") {
      return { status: "error", statusCode: file.status === "missing" ? 410 : 503, error: file.status === "missing" ? "artifact_gone" : "unavailable", ...(file.reason === undefined ? {} : { reason: file.reason }) };
    }

    const media = artifactMediaMetadata(operation.artifactKind, operation.artifactMediaType, operation.path);
    const policy = previewPolicy(media.mediaType, true);
    if (input.purpose === "preview" && policy.mode !== "safe_text") {
      return { status: "error", statusCode: 415, error: "artifact_preview_unsupported", reason: "active_or_unknown_media_is_download_only" };
    }
    const maxAllowed = input.purpose === "preview" ? PROJECT_ARTIFACT_PREVIEW_MAX_BYTES : PROJECT_ARTIFACT_DOWNLOAD_MAX_CHUNK_BYTES;
    const maxBytes = input.maxBytes ?? (input.purpose === "preview" ? 64 * 1024 : 1024 * 1024);
    const offset = input.offset ?? 0;
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(maxBytes) || maxBytes < 1) {
      return { status: "error", statusCode: 400, error: "invalid_artifact_request", reason: "invalid_content_range" };
    }
    if (maxBytes > maxAllowed) return { status: "error", statusCode: 413, error: "artifact_content_too_large", reason: `max_bytes_exceeds_${maxAllowed}` };
    if ((file.value.sizeBytes === 0 && offset !== 0) || (file.value.sizeBytes > 0 && offset >= file.value.sizeBytes)) {
      return { status: "error", statusCode: 416, error: "artifact_range_not_satisfiable" };
    }

    const contentHash = await hashFile(file.value.absolutePath);
    if (operation.afterHash !== undefined && operation.afterHash !== contentHash) {
      return { status: "error", statusCode: 409, error: "artifact_content_changed", reason: "immutable_content_hash_mismatch" };
    }
    const length = Math.min(maxBytes, Math.max(0, file.value.sizeBytes - offset));
    const content = await readFileChunk(file.value.absolutePath, offset, length);
    const endOffset = content.length === 0 ? -1 : offset + content.length - 1;
    const nextOffset = offset + content.length;
    const truncated = nextOffset < file.value.sizeBytes;
    const displayName = operation.artifactDisplayName ?? path.basename(operation.path);
    const mediaType = media.mediaType ?? "application/octet-stream";
    return {
      status: "ok",
      value: {
        projectId: input.projectId,
        artifactId: input.artifactId,
        displayName,
        kind: media.kind,
        mediaType,
        revision: operation.artifactRevision ?? 1,
        purpose: input.purpose,
        encoding: "base64",
        content: content.toString("base64"),
        contentHash,
        range: {
          offset,
          endOffset,
          length: content.length,
          totalBytes: file.value.sizeBytes,
          truncated,
          ...(truncated ? { nextOffset } : {})
        },
        contentDisposition: { type: input.purpose === "preview" ? "inline" : "attachment", filename: safeFilename(displayName) },
        security: {
          rendering: input.purpose === "preview" ? "text_only" : "download_only",
          activeContent: "blocked",
          scripts: "blocked",
          externalResources: "blocked"
        }
      }
    };
  }

  private async resolveProjectScope(projectId: string, actorRef: string | undefined): Promise<ProjectArtifactServiceResult<true>> {
    const project = await this.#repositories.projects.get(projectId);
    if (project === undefined) return { status: "error", statusCode: 404, error: "project_not_found" };
    if (project.status !== "active") return { status: "error", statusCode: 410, error: "artifact_gone", reason: "project_archived" };
    if (actorRef !== undefined) {
      const sessions = await this.#repositories.agentSessions.list();
      if (!sessions.some((session) => session.projectId === projectId && session.actorUserId === actorRef)) {
        return { status: "error", statusCode: 403, error: "denied", reason: "actor_not_bound_to_project" };
      }
    }
    return { status: "ok", value: true };
  }
}

export function artifactMetadataForKind(value: string): ArtifactMediaMetadata {
  const kind = value.trim().toLowerCase();
  if (kind === "markdown" || kind === "md") return { kind: "document", mediaType: "text/markdown" };
  if (kind === "text" || kind === "txt") return { kind: "document", mediaType: "text/plain" };
  if (kind === "patch" || kind === "diff") return { kind: "document", mediaType: "text/x-diff" };
  if (kind === "json") return { kind: "data", mediaType: "application/json" };
  if (kind === "csv") return { kind: "data", mediaType: "text/csv" };
  if (kind === "html" || kind === "htm") return { kind: "document", mediaType: "text/html" };
  if (kind === "svg") return { kind: "image", mediaType: "image/svg+xml" };
  if (kind === "pdf") return { kind: "document", mediaType: "application/pdf" };
  if (["png", "jpeg", "jpg", "gif", "webp"].includes(kind)) return { kind: "image", mediaType: kind === "jpg" ? "image/jpeg" : `image/${kind}` };
  if (["zip", "tar", "gzip", "gz"].includes(kind)) return { kind: "archive", mediaType: kind === "zip" ? "application/zip" : kind === "tar" ? "application/x-tar" : "application/gzip" };
  return { kind: "unknown" };
}

function artifactMediaMetadata(storedKind: ProjectArtifactKind | undefined, storedMediaType: string | undefined, filePath: string): ArtifactMediaMetadata {
  if (storedKind !== undefined || storedMediaType !== undefined) return { kind: storedKind ?? "unknown", ...(storedMediaType === undefined ? {} : { mediaType: storedMediaType }) };
  return artifactMetadataForKind(path.extname(filePath).slice(1));
}

function previewPolicy(mediaType: string | undefined, available: boolean): ProjectArtifactPreviewPolicy {
  if (!available) return { mode: "unavailable", activeContent: "blocked", scripts: "blocked", externalResources: "blocked" };
  const safeText = mediaType !== undefined && ["text/plain", "text/markdown", "text/x-diff", "text/csv", "application/json"].includes(mediaType);
  return {
    mode: safeText ? "safe_text" : "download_only",
    ...(safeText ? { maxBytes: PROJECT_ARTIFACT_PREVIEW_MAX_BYTES } : {}),
    activeContent: "blocked",
    scripts: "blocked",
    externalResources: "blocked"
  };
}

function artifactIdForOperation(operation: WorkspaceFileOperation): string {
  return operation.artifactId ?? `artifact_${operation.toolCallId}`;
}

async function resolveArtifactFile(view: RunWorkspaceView, artifactPath: string): Promise<{ readonly status: "available"; readonly value: ResolvedArtifactFile } | { readonly status: "missing" | "unavailable"; readonly reason?: string }> {
  const root = await realpath(view.artifactDir).catch(() => undefined);
  if (root === undefined) return { status: "missing", reason: "artifact_directory_missing" };
  const candidate = path.resolve(root, artifactPath);
  if (!isInside(root, candidate)) return { status: "unavailable", reason: "artifact_path_escape_denied" };
  const found = await realpath(candidate).catch(() => undefined);
  if (found === undefined) return { status: "missing", reason: "artifact_content_missing" };
  if (!isInside(root, found)) return { status: "unavailable", reason: "artifact_symlink_escape_denied" };
  const stats = await stat(found).catch(() => undefined);
  if (stats === undefined) return { status: "missing", reason: "artifact_content_missing" };
  if (!stats.isFile()) return { status: "unavailable", reason: "artifact_content_not_a_file" };
  return { status: "available", value: { absolutePath: found, sizeBytes: stats.size } };
}

function isInside(root: string, candidate: string): boolean {
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  return candidate === root || candidate.startsWith(prefix);
}

async function hashFile(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return `sha256:${hash.digest("hex")}`;
}

async function readFileChunk(filePath: string, offset: number, length: number): Promise<Buffer> {
  if (length === 0) return Buffer.alloc(0);
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(length);
    const result = await handle.read(buffer, 0, length, offset);
    return buffer.subarray(0, result.bytesRead);
  } finally {
    await handle.close();
  }
}

function encodeArtifactCursor(projectId: string, actorRef: string | undefined, operation: WorkspaceFileOperation): string {
  return Buffer.from(JSON.stringify({ v: 1, projectId, actorHash: actorScopeHash(actorRef), artifactId: artifactIdForOperation(operation) }), "utf8").toString("base64url");
}

function decodeArtifactCursor(cursor: string | undefined, projectId: string, actorRef: string | undefined, operations: readonly WorkspaceFileOperation[]): ProjectArtifactServiceResult<number> {
  if (cursor === undefined) return { status: "ok", value: 0 };
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("invalid_cursor");
    const value = parsed as Record<string, unknown>;
    if (value.v !== 1 || value.projectId !== projectId || value.actorHash !== actorScopeHash(actorRef) || typeof value.artifactId !== "string") throw new Error("invalid_cursor_scope");
    const index = operations.findIndex((operation) => artifactIdForOperation(operation) === value.artifactId);
    if (index < 0) throw new Error("cursor_artifact_missing");
    return { status: "ok", value: index + 1 };
  } catch {
    return { status: "error", statusCode: 400, error: "artifact_cursor_invalid" };
  }
}

function actorScopeHash(actorRef: string | undefined): string {
  return createHash("sha256").update(actorRef ?? "*").digest("hex").slice(0, 16);
}

function safeFilename(value: string): string {
  const sanitized = value.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/gu, "-").trim().slice(0, 180);
  return sanitized.length === 0 ? "artifact" : sanitized;
}
