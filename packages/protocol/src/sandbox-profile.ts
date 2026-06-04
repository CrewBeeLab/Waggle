export type SandboxScope = "none" | "tool" | "run" | "session" | "workspace" | "environment";

export interface MountPolicy {
  readonly source: string;
  readonly target: string;
  readonly access: "ro" | "rw";
}

export interface SandboxProfile {
  readonly id: string;
  readonly scope: SandboxScope;
  readonly backend: "none" | "process" | "git_worktree" | "docker" | "kubernetes" | "ssh" | "native_harness";
  readonly filesystem: "none" | "ro" | "staged" | "rw" | "workspace_rw";
  readonly network: "none" | "product_only" | "allowlist" | "full";
  readonly shell: "deny" | "ask" | "allow";
  readonly mounts: readonly MountPolicy[];
  readonly secrets: "none" | "proxy_only";
  readonly lifecycle: "ephemeral" | "session" | "workspace";
}

export interface SandboxRule {
  readonly scope: SandboxScope;
  readonly profileRef: string;
  readonly reason: string;
}
