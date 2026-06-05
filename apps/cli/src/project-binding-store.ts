import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface WaggleCliConfig {
  readonly defaultServerUrl?: string;
  readonly auth?: { readonly type: "none" | "bearer"; readonly token?: string };
  readonly defaults?: { readonly agentPackageId?: string; readonly streamMode?: "sse" | "polling" };
}

export interface ProjectBinding {
  readonly projectId?: string;
  readonly controlPlaneUrl?: string;
  readonly localProjectRoot?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export function readCliConfig(): WaggleCliConfig {
  const configPath = join(homedir(), ".waggle", "config.json");
  if (!existsSync(configPath)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath, "utf8"));
    return isCliConfig(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function readProjectBinding(projectRoot: string): ProjectBinding | undefined {
  const bindingPath = join(projectRoot, ".waggle", "project.json");
  if (!existsSync(bindingPath)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(bindingPath, "utf8"));
    return isProjectBinding(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function writeProjectBinding(projectRoot: string, binding: ProjectBinding): void {
  const waggleDir = join(projectRoot, ".waggle");
  if (!existsSync(waggleDir)) mkdirSync(waggleDir, { recursive: true });
  const existing = readProjectBinding(projectRoot);
  const now = new Date().toISOString();
  writeFileSync(join(waggleDir, "project.json"), JSON.stringify({ ...existing, ...binding, createdAt: existing?.createdAt ?? binding.createdAt ?? now, updatedAt: now }, null, 2), "utf8");
}

function isCliConfig(value: unknown): value is WaggleCliConfig {
  return isRecord(value);
}

function isProjectBinding(value: unknown): value is ProjectBinding {
  return isRecord(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
