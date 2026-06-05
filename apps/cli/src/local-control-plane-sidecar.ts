import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface LocalControlPlaneSidecarOptions {
  readonly server: string;
  readonly enabled: boolean;
}

export interface LocalControlPlaneSidecar {
  readonly started: boolean;
  dispose(): void;
}

export async function serveLocalControlPlane(server: string): Promise<void> {
  const mainPath = controlPlaneMainPath();
  if (!existsSync(mainPath)) throw new Error(`Control Plane build not found at ${mainPath}. Run waggle build first.`);
  const serverUrl = new URL(server);
  const port = serverPort(serverUrl);
  const child = spawn(process.execPath, [mainPath], { cwd: waggleWorkspaceRoot(), stdio: "inherit", env: controlPlaneEnvironment(serverUrl, port) });
  await new Promise<void>((resolvePromise) => child.on("exit", () => resolvePromise()));
}

export async function ensureLocalControlPlaneSidecar(options: LocalControlPlaneSidecarOptions): Promise<LocalControlPlaneSidecar> {
  if (!options.enabled || !isLocalhostUrl(options.server)) return { started: false, dispose: noop };
  if (await canReachHealth(options.server)) return { started: false, dispose: noop };
  const mainPath = controlPlaneMainPath();
  if (!existsSync(mainPath)) throw new Error(`localhost Control Plane is unavailable and sidecar build was not found at ${mainPath}. Run waggle build or pass --server.`);
  const serverUrl = new URL(options.server);
  const port = serverPort(serverUrl);
  const child = spawn(process.execPath, [mainPath], {
    cwd: waggleWorkspaceRoot(),
    stdio: ["ignore", "ignore", "pipe"],
    env: controlPlaneEnvironment(serverUrl, port)
  });
  child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(chunk));
  await waitForHealth(options.server, child);
  return { started: true, dispose: () => stopChild(child) };
}

function controlPlaneEnvironment(serverUrl: URL, port: number): NodeJS.ProcessEnv {
  return { ...process.env, WAGGLE_HTTP_HOST: serverUrl.hostname, WAGGLE_HTTP_PORT: String(port), WAGGLE_PROFILE: process.env.WAGGLE_PROFILE ?? "desktop-local", WAGGLE_STORAGE_DRIVER: process.env.WAGGLE_STORAGE_DRIVER ?? "sqlite" };
}

async function canReachHealth(server: string): Promise<boolean> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 500);
  try {
    const response = await fetch(`${server.replace(/\/$/, "")}/waggle/v1/health`, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

async function waitForHealth(server: string, child: ChildProcess): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10000) {
    if (child.exitCode !== null) throw new Error(`Control Plane sidecar exited before becoming healthy: ${child.exitCode}`);
    if (await canReachHealth(server)) return;
    await delay(250);
  }
  stopChild(child);
  throw new Error(`Control Plane sidecar did not become healthy at ${server}`);
}

function stopChild(child: ChildProcess): void {
  if (child.exitCode === null) child.kill();
}

function isLocalhostUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  } catch {
    return false;
  }
}

function serverPort(url: URL): number {
  if (url.port.length > 0) return Number.parseInt(url.port, 10);
  return url.protocol === "https:" ? 443 : 80;
}

function controlPlaneMainPath(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../control-plane/dist/main.js");
}

function waggleWorkspaceRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
}

async function delay(milliseconds: number): Promise<void> {
  await new Promise<void>((resolvePromise) => globalThis.setTimeout(resolvePromise, milliseconds));
}

function noop(): void {}
