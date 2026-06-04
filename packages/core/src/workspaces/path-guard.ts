import path from "node:path";
import type { WorkspacePolicy, WorkspaceRecord } from "@crewbeelab/waggle-protocol";

export type WorkspacePathOperation = "read" | "write" | "delete" | "search" | "glob";

export interface PathDecision {
  readonly decision: "allow" | "ask" | "deny";
  readonly reason: string;
  readonly relativePath?: string;
  readonly absolutePath?: string;
}

export interface ValidateWorkspacePathInput {
  readonly workspace: WorkspaceRecord;
  readonly policy: WorkspacePolicy;
  readonly userPath: string;
  readonly operation: WorkspacePathOperation;
}

export function validateWorkspacePath(input: ValidateWorkspacePathInput): PathDecision {
  if (input.userPath.length === 0 || input.userPath.includes("\0")) {
    return { decision: "deny", reason: "empty_or_null_path" };
  }

  if (input.workspace.canonicalRoot === undefined) {
    return { decision: "deny", reason: "workspace_has_no_canonical_root" };
  }

  const normalizedUserPath = input.userPath.replaceAll("\\", "/");
  if (path.isAbsolute(normalizedUserPath) && input.policy.externalDirectory === "deny") {
    return { decision: "deny", reason: "absolute_path_denied" };
  }

  const relativePath = path.normalize(normalizedUserPath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return { decision: "deny", reason: "path_traversal_denied" };
  }

  const absolutePath = path.resolve(input.workspace.canonicalRoot, relativePath);
  const rootWithSeparator = input.workspace.canonicalRoot.endsWith(path.sep) ? input.workspace.canonicalRoot : `${input.workspace.canonicalRoot}${path.sep}`;
  if (absolutePath !== input.workspace.canonicalRoot && !absolutePath.startsWith(rootWithSeparator)) {
    return { decision: "deny", reason: "workspace_escape_denied", relativePath, absolutePath };
  }

  if (matchesAny(relativePath, input.policy.secretGlobs)) {
    return { decision: "deny", reason: "secret_path_denied", relativePath, absolutePath };
  }

  if (matchesAny(relativePath, input.policy.deniedGlobs)) {
    return { decision: "deny", reason: "denied_glob", relativePath, absolutePath };
  }

  if ((input.operation === "write" || input.operation === "delete") && !matchesAny(relativePath, input.policy.writableGlobs)) {
    return { decision: "deny", reason: "not_writable", relativePath, absolutePath };
  }

  if ((input.operation === "read" || input.operation === "search" || input.operation === "glob") && !matchesAny(relativePath, input.policy.readableGlobs)) {
    return { decision: "deny", reason: "not_readable", relativePath, absolutePath };
  }

  return { decision: "allow", reason: "workspace_path_allowed", relativePath, absolutePath };
}

function matchesAny(relativePath: string, globs: readonly string[]): boolean {
  return globs.some((glob) => matchWorkspaceGlob(relativePath, glob));
}

export function matchWorkspaceGlob(relativePath: string, glob: string): boolean {
  const normalizedPath = relativePath.replaceAll("\\", "/");
  const normalizedGlob = glob.replaceAll("\\", "/");
  if (normalizedGlob === "**/*") return true;
  return globToRegExp(normalizedGlob).test(normalizedPath);
}

function globToRegExp(glob: string): RegExp {
  let pattern = "^";
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index];
    const next = glob[index + 1];
    if (char === "*" && next === "*") {
      const afterGlobStar = glob[index + 2];
      if (afterGlobStar === "/") {
        pattern += "(?:.*/)?";
        index += 2;
      } else {
        pattern += ".*";
        index += 1;
      }
      continue;
    }
    if (char === "*") {
      pattern += "[^/]*";
      continue;
    }
    if (char === "?") {
      pattern += "[^/]";
      continue;
    }
    pattern += escapeRegexChar(char);
  }
  pattern += "$";
  return new RegExp(pattern);
}

function escapeRegexChar(char: string | undefined): string {
  if (char === undefined) return "";
  return /[\\^$+?.()|{}[\]]/.test(char) ? `\\${char}` : char;
}
