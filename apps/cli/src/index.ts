#!/usr/bin/env node
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import type { JsonObject } from "@waggle-ai/sdk/contracts";
import { createWaggleInteractiveClient, type ClientProjectRef, type WaggleInteractiveClient } from "@waggle-ai/sdk/interactive";
import { createLocalProjectRef } from "@waggle-ai/sdk/node";
import type { RunViewState } from "@waggle-ai/sdk/view";

interface WaggleCliConfig {
  readonly defaultServerUrl?: string;
  readonly auth?: { readonly type: "none" | "bearer"; readonly token?: string };
  readonly defaults?: { readonly agentPackageId?: string; readonly streamMode?: "sse" | "polling" };
}

interface ProjectBinding {
  readonly projectId?: string;
  readonly controlPlaneUrl?: string;
  readonly localProjectRoot?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

interface CliOptions {
  readonly server: string;
  readonly authToken?: string;
  readonly project?: string;
  readonly projectId?: string;
  readonly packageId?: string;
  readonly actor: string;
  readonly format: "text" | "json" | "ndjson";
  readonly streamMode: "sse" | "polling";
  readonly trace: boolean;
  readonly permission: boolean;
  readonly execute: boolean;
  readonly nonInteractive: boolean;
  readonly autoDeny: boolean;
  readonly sidecar: boolean;
}

const cliConfig = readCliConfig();
const defaultServerUrl = process.env.WAGGLE_SERVER_URL ?? cliConfig.defaultServerUrl ?? "http://127.0.0.1:8787";
const defaultActor = process.env.WAGGLE_ACTOR_REF ?? "local-cli";

main(process.argv.slice(2)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`waggle: ${message}`);
  process.exitCode = 1;
});

async function main(argv: readonly string[]): Promise<void> {
  const command = argv[0] ?? "chat";
  if (command === "help" || command === "--help" || command === "-h") return printHelp();
  if (command === "doctor") return doctor(parseOptions(argv.slice(1)));
  if (command === "init") return initProject(parseOptions(argv.slice(1)));
  if (command === "serve") return serve(parseOptions(argv.slice(1)));
  if (command === "project") return projectCommand(argv.slice(1));
  if (command === "run") return runCommand(argv.slice(1));
  if (command === "trace") return showTrace(argv.slice(1));
  if (command === "permission") return showPermission(argv.slice(1));
  if (command === "confirm") return confirm(argv.slice(1));
  if (command === "chat") return chat(parseOptions(argv.slice(1)));
  if (!command.startsWith("-")) return chat(parseOptions(["--project", command, ...argv.slice(1)]));
  printHelp();
}

async function doctor(options: CliOptions): Promise<void> {
  const prepared = await prepareClient(options);
  try {
    const [bootstrap, compatibility] = await Promise.all([prepared.client.bootstrap(), prepared.client.compatibility()]);
    printJsonOrText(options.format, {
      server: options.server,
      bootstrap,
      compatibility,
      sidecar: prepared.sidecarStarted ? "started" : "existing_or_remote",
      transport: "http_first_sidecar_local_embedded_later"
    });
  } finally {
    prepared.dispose();
  }
}

async function serve(options: CliOptions): Promise<void> {
  const mainPath = controlPlaneMainPath();
  if (!existsSync(mainPath)) throw new Error(`Control Plane build not found at ${mainPath}. Run waggle build first.`);
  const serverUrl = new URL(options.server);
  const port = serverPort(serverUrl);
  const child = spawn(process.execPath, [mainPath], { cwd: waggleWorkspaceRoot(), stdio: "inherit", env: { ...process.env, WAGGLE_HTTP_HOST: serverUrl.hostname, WAGGLE_HTTP_PORT: String(port), WAGGLE_PROFILE: process.env.WAGGLE_PROFILE ?? "desktop-local", WAGGLE_STORAGE_DRIVER: process.env.WAGGLE_STORAGE_DRIVER ?? "sqlite" } });
  await new Promise<void>((resolvePromise) => child.on("exit", () => resolvePromise()));
}

function initProject(options: CliOptions): void {
  const projectRoot = resolve(options.project ?? process.cwd());
  const waggleDir = join(projectRoot, ".waggle");
  if (!existsSync(waggleDir)) mkdirSync(waggleDir, { recursive: true });
  const waggleMd = join(projectRoot, "WAGGLE.md");
  if (!existsSync(waggleMd)) {
    writeFileSync(waggleMd, "# Project Instructions\n\n## Project Goal\n\n## Architecture Notes\n\n## Important Files\n\n## Test Commands\n\n## Safety Notes\n\n## Do Not Touch\n", "utf8");
  }
  writeProjectBinding(projectRoot, {
    ...readProjectBinding(projectRoot),
    localProjectRoot: projectRoot,
    controlPlaneUrl: options.server
  });
  console.log(`Initialized Waggle project at ${projectRoot}`);
}

async function projectCommand(argv: readonly string[]): Promise<void> {
  const subcommand = argv[0] ?? "list";
  const options = parseOptions(argv.slice(1));
  const prepared = await prepareClient(options);
  try {
    const client = prepared.client;
    if (subcommand === "list") return printJsonOrText(options.format, await client.listProjects());
    if (subcommand === "open") {
      const projectPathOrId = firstPositional(argv.slice(1)) ?? options.project ?? process.cwd();
      if (projectPathOrId.startsWith("prj_")) return printJsonOrText(options.format, await client.sdk.projects.get(projectPathOrId));
      const projectRoot = resolve(projectPathOrId);
      const project = await resolveProjectForOptions(client, { ...options, project: projectRoot });
      writeProjectBinding(projectRoot, { projectId: project.projectId, localProjectRoot: projectRoot, controlPlaneUrl: options.server });
      return printJsonOrText(options.format, { project });
    }
  } finally {
    prepared.dispose();
  }
  throw new Error(`unknown project command: ${subcommand}`);
}

async function runCommand(argv: readonly string[]): Promise<void> {
  const subcommand = argv[0];
  if (subcommand === "status") return runStatus(argv.slice(1));
  if (subcommand === "watch") return runWatch(argv.slice(1));
  return runTask(argv);
}

async function runTask(argv: readonly string[]): Promise<void> {
  const task = firstPositional(argv);
  if (task === undefined) throw new Error("missing task. Usage: waggle run \"task\" --package <agentPackageId>");
  const options = parseOptions(argv);
  await runTaskInternal(task, options);
}

async function runTaskInternal(task: string, options: CliOptions): Promise<string> {
  const agentPackageId = options.packageId ?? cliConfig.defaults?.agentPackageId ?? process.env.WAGGLE_AGENT_PACKAGE_ID;
  if (agentPackageId === undefined) throw new Error("missing --package <agentPackageId> or WAGGLE_AGENT_PACKAGE_ID");

  const prepared = await prepareClient(options);
  try {
    const client = prepared.client;
    const project = await resolveProjectForOptions(client, options);
    const run = await client.createRun({ projectId: project.projectId, agentPackageId, actorRef: options.actor, input: { task, client: "waggle-cli" }, idempotencyKey: `cli_${Date.now()}` });
    emit(options, { type: "run.created", runId: run.runId, projectId: project.projectId, status: run.status });
    if (options.execute) await client.executeRun(run.runId);

    const handledConfirmations = new Set<string>();
    if (options.streamMode === "polling" || options.streamMode === "sse") {
      for await (const state of client.watchRun(run.runId)) {
        renderState(options, state);
        const confirmationAction = await handlePendingConfirmations(client, options, run.runId, handledConfirmations);
        if (confirmationAction === "stop") break;
        if (state.completed) break;
      }
    }
    if (options.trace) await showRunEvidenceWithClient(client, options, run.runId, "trace");
    if (options.permission) await showRunEvidenceWithClient(client, options, run.runId, "permission");
    return run.runId;
  } finally {
    prepared.dispose();
  }
}

async function runStatus(argv: readonly string[]): Promise<void> {
  const runId = firstPositional(argv);
  if (runId === undefined) throw new Error("missing runId");
  const options = parseOptions(argv);
  const prepared = await prepareClient(options);
  try {
    printJsonOrText(options.format, await prepared.client.sdk.runs.get(runId));
  } finally {
    prepared.dispose();
  }
}

async function runWatch(argv: readonly string[]): Promise<void> {
  const runId = firstPositional(argv);
  if (runId === undefined) throw new Error("missing runId");
  const options = parseOptions(argv);
  const prepared = await prepareClient(options);
  try {
    const handledConfirmations = new Set<string>();
    for await (const state of prepared.client.watchRun(runId)) {
      renderState(options, state);
      const confirmationAction = await handlePendingConfirmations(prepared.client, options, runId, handledConfirmations);
      if (confirmationAction === "stop") break;
      if (state.completed) break;
    }
  } finally {
    prepared.dispose();
  }
}

async function chat(options: CliOptions): Promise<void> {
  if (!process.stdin.isTTY) {
    console.log("Waggle chat-lite requires an interactive terminal. Use: waggle run \"task\" --package <agentPackageId>");
    return;
  }
  const prepared = await prepareClient(options);
  const client = prepared.client;
  try {
    const project = await resolveProjectForOptions(client, options);
    console.log(`Waggle project: ${project.displayName} (${project.projectId})`);
    console.log(`Server: ${options.server}`);
    console.log("Type /help for commands, /exit to quit.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    while (true) {
      const input = (await rl.question("> ")).trim();
      if (input.length === 0) continue;
      if (input === "/exit") break;
      if (input === "/help") {
        console.log("/doctor, /trace <runId>, /permission <runId>, /confirm <runId>, /exit");
        continue;
      }
      if (input === "/doctor") {
        await doctor(options);
        continue;
      }
      const slash = input.match(/^\/(trace|permission|confirm)\s+(\S+)/u);
      if (slash !== null) {
        const slashCommand = slash[1];
        const slashRunId = slash[2];
        if (slashRunId === undefined) continue;
        if (slashCommand === "trace") await showRunEvidence(options, slashRunId, "trace");
        if (slashCommand === "permission") await showRunEvidence(options, slashRunId, "permission");
        if (slashCommand === "confirm") await listConfirmations(options, slashRunId);
        continue;
      }
      await runTaskInternal(input, options);
    }
  } finally {
    rl.close();
  }
  } finally {
    prepared.dispose();
  }
}

async function showTrace(argv: readonly string[]): Promise<void> {
  const runId = firstPositional(argv);
  if (runId === undefined) throw new Error("missing runId");
  await showRunEvidence(parseOptions(argv), runId, "trace");
}

async function showPermission(argv: readonly string[]): Promise<void> {
  const runId = firstPositional(argv);
  if (runId === undefined) throw new Error("missing runId");
  await showRunEvidence(parseOptions(argv), runId, "permission");
}

async function confirm(argv: readonly string[]): Promise<void> {
  const runId = firstPositional(argv);
  if (runId === undefined) throw new Error("missing runId");
  const options = parseOptions(argv);
  const confirmationId = readFlag(argv, "--proposal") ?? readFlag(argv, "--confirmation");
  if (confirmationId === undefined) return listConfirmations(options, runId);
  const decision = readFlag(argv, "--decision") ?? "approve";
  if (!isDecision(decision)) throw new Error(`unsupported decision: ${decision}`);
  const reason = readFlag(argv, "--reason");
  const prepared = await prepareClient(options);
  try {
    const result = await prepared.client.decideConfirmation(runId, confirmationId, {
      decision,
      decidedBy: options.actor,
      ...(reason === undefined ? {} : { reason })
    });
    printJsonOrText(options.format, result);
  } finally {
    prepared.dispose();
  }
}

async function listConfirmations(options: CliOptions, runId: string): Promise<void> {
  const prepared = await prepareClient(options);
  try {
    printJsonOrText(options.format, await prepared.client.sdk.runs.confirmations(runId));
  } finally {
    prepared.dispose();
  }
}

async function handlePendingConfirmations(client: WaggleInteractiveClient, options: CliOptions, runId: string, handledConfirmations: Set<string>): Promise<"continue" | "stop"> {
  const response = await client.sdk.runs.confirmations(runId).catch(() => ({ confirmations: [] as readonly JsonObject[] }));
  const pending = response.confirmations.filter((confirmation) => isPendingConfirmation(confirmation) && !handledConfirmations.has(readConfirmationId(confirmation)));
  for (const confirmation of pending) {
    const confirmationId = readConfirmationId(confirmation);
    handledConfirmations.add(confirmationId);
    if (options.nonInteractive) {
      emit(options, { type: "confirmation.required", runId, confirmationId, mode: "non_interactive_pending" });
      process.exitCode = process.exitCode ?? 2;
      return "stop";
    }
    const decision = options.autoDeny ? "deny" : await promptConfirmationDecision(confirmation);
    const reason = options.autoDeny ? "auto-deny requested by CLI" : "decided from waggle CLI";
    const result = await client.decideConfirmation(runId, confirmationId, { decision, decidedBy: options.actor, reason });
    emit(options, { type: "confirmation.decided", runId, confirmationId, decision, result: jsonRecordOrEmpty(result) });
    if (decision === "deny") return "stop";
  }
  return "continue";
}

async function promptConfirmationDecision(confirmation: JsonObject): Promise<"approve" | "deny"> {
  const proposal = readJsonObject(confirmation, "proposal");
  const summary = readString(proposal, "summary") ?? readString(confirmation, "summary") ?? readString(confirmation, "id") ?? "confirmation required";
  const risk = readString(proposal, "riskLevel") ?? readString(confirmation, "risk") ?? "unknown";
  console.log("[confirmation required]");
  console.log(`Summary: ${summary}`);
  console.log(`Risk: ${risk}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question("Approve once? [y/N] ")).trim().toLowerCase();
    return answer === "y" || answer === "yes" ? "approve" : "deny";
  } finally {
    rl.close();
  }
}

function isPendingConfirmation(confirmation: JsonObject): boolean {
  const status = readString(confirmation, "status");
  if (status === "pending") return true;
  if (readJsonObject(confirmation, "decision") !== undefined) return false;
  return status === undefined;
}

function readConfirmationId(confirmation: JsonObject): string {
  return readString(confirmation, "id") ?? readString(confirmation, "proposalId") ?? "confirmation_unknown";
}

async function showRunEvidence(options: CliOptions, runId: string, kind: "trace" | "permission"): Promise<void> {
  const prepared = await prepareClient(options);
  try {
    await showRunEvidenceWithClient(prepared.client, options, runId, kind);
  } finally {
    prepared.dispose();
  }
}

async function showRunEvidenceWithClient(client: WaggleInteractiveClient, options: CliOptions, runId: string, kind: "trace" | "permission"): Promise<void> {
  const evidence = await client.fetchEvidence(runId);
  printJsonOrText(options.format, kind === "trace" ? evidence.trace : { boundary: evidence.boundary, permissions: evidence.permissions, permissionDecisions: evidence.permissionDecisions, confirmations: evidence.confirmations });
}

async function resolveProjectForOptions(client: WaggleInteractiveClient, options: CliOptions) {
  if (options.projectId !== undefined) return client.resolveProject({ projectId: options.projectId });
  const projectRoot = resolve(options.project ?? process.cwd());
  const binding = readProjectBinding(projectRoot);
  if (binding?.projectId !== undefined && binding.controlPlaneUrl === options.server) return client.resolveProject({ projectId: binding.projectId });
  const local = createLocalProjectRef(projectRoot, basename(projectRoot));
  const ref: ClientProjectRef = { displayName: local.displayName, kind: local.kind, source: local.source };
  const project = await client.resolveProject(ref);
  writeProjectBinding(projectRoot, { projectId: project.projectId, localProjectRoot: projectRoot, controlPlaneUrl: options.server });
  return project;
}

function createInteractiveClient(options: CliOptions): WaggleInteractiveClient {
  return createWaggleInteractiveClient({
    apiBaseUrl: options.server,
    auth: options.authToken === undefined ? { type: "none" } : { type: "bearer", token: options.authToken },
    stream: { preferred: options.streamMode, pollingIntervalMs: 750 }
  });
}

interface PreparedClient {
  readonly client: WaggleInteractiveClient;
  readonly sidecarStarted: boolean;
  dispose(): void;
}

async function prepareClient(options: CliOptions): Promise<PreparedClient> {
  const sidecar = await ensureLocalSidecar(options);
  return { client: createInteractiveClient(options), sidecarStarted: sidecar.started, dispose: sidecar.dispose };
}

async function ensureLocalSidecar(options: CliOptions): Promise<{ readonly started: boolean; dispose(): void }> {
  if (!options.sidecar || !isLocalhostUrl(options.server)) return { started: false, dispose: noop };
  if (await canReachHealth(options.server)) return { started: false, dispose: noop };
  const mainPath = controlPlaneMainPath();
  if (!existsSync(mainPath)) throw new Error(`localhost Control Plane is unavailable and sidecar build was not found at ${mainPath}. Run waggle build or pass --server.`);
  const serverUrl = new URL(options.server);
  const port = serverPort(serverUrl);
  const child = spawn(process.execPath, [mainPath], {
    cwd: waggleWorkspaceRoot(),
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, WAGGLE_HTTP_HOST: serverUrl.hostname, WAGGLE_HTTP_PORT: String(port), WAGGLE_PROFILE: process.env.WAGGLE_PROFILE ?? "desktop-local", WAGGLE_STORAGE_DRIVER: process.env.WAGGLE_STORAGE_DRIVER ?? "sqlite" }
  });
  child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(chunk));
  await waitForHealth(options.server, child);
  return { started: true, dispose: () => stopChild(child) };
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

function renderState(options: CliOptions, state: RunViewState): void {
  const event = state.events.at(-1);
  if (event === undefined) return;
  if (options.format === "ndjson") return console.log(JSON.stringify(event));
  if (options.format === "json") return;
  if (event.kind === "run_event") console.log(`[${event.sequence}] ${event.type}`);
  else console.log("[unknown event]");
}

function emit(options: CliOptions, value: JsonObject): void {
  if (options.format === "ndjson" || options.format === "json") console.log(JSON.stringify(value));
  else console.log(`[${String(value.type)}] ${String(value.runId ?? "")}`.trim());
}

function printJsonOrText(format: CliOptions["format"], value: unknown): void {
  if (format === "ndjson") console.log(JSON.stringify(value));
  else console.log(JSON.stringify(value, null, 2));
}

function parseOptions(argv: readonly string[]): CliOptions {
  const project = readFlag(argv, "--project");
  const projectId = readFlag(argv, "--project-id");
  const packageId = readFlag(argv, "--package") ?? readFlag(argv, "--package-id");
  const authToken = readFlag(argv, "--token") ?? process.env.WAGGLE_AUTH_TOKEN ?? (cliConfig.auth?.type === "bearer" ? cliConfig.auth.token : undefined);
  return {
    server: readFlag(argv, "--server") ?? defaultServerUrl,
    actor: readFlag(argv, "--actor") ?? defaultActor,
    format: readFormat(readFlag(argv, "--format")),
    streamMode: readStreamMode(readFlag(argv, "--stream") ?? cliConfig.defaults?.streamMode),
    trace: argv.includes("--trace"),
    permission: argv.includes("--permission"),
    execute: !argv.includes("--no-execute"),
    nonInteractive: argv.includes("--non-interactive"),
    autoDeny: argv.includes("--auto-deny"),
    sidecar: !argv.includes("--no-sidecar"),
    ...(authToken === undefined ? {} : { authToken }),
    ...(project === undefined ? {} : { project }),
    ...(projectId === undefined ? {} : { projectId }),
    ...(packageId === undefined ? {} : { packageId })
  };
}

function readCliConfig(): WaggleCliConfig {
  const configPath = join(homedir(), ".waggle", "config.json");
  if (!existsSync(configPath)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath, "utf8"));
    return isCliConfig(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function readProjectBinding(projectRoot: string): ProjectBinding | undefined {
  const path = join(projectRoot, ".waggle", "project.json");
  if (!existsSync(path)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    return isProjectBinding(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function writeProjectBinding(projectRoot: string, binding: ProjectBinding): void {
  const waggleDir = join(projectRoot, ".waggle");
  if (!existsSync(waggleDir)) mkdirSync(waggleDir, { recursive: true });
  const existing = readProjectBinding(projectRoot);
  const now = new Date().toISOString();
  writeFileSync(join(waggleDir, "project.json"), JSON.stringify({ ...existing, ...binding, createdAt: existing?.createdAt ?? binding.createdAt ?? now, updatedAt: now }, null, 2), "utf8");
}

function readFormat(value: string | undefined): CliOptions["format"] {
  return value === "json" || value === "ndjson" ? value : "text";
}

function readStreamMode(value: string | undefined): CliOptions["streamMode"] {
  return value === "polling" ? "polling" : "sse";
}

function readFlag(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  const value = index < 0 ? undefined : argv[index + 1];
  return value === undefined || value.startsWith("--") ? undefined : value;
}

function firstPositional(argv: readonly string[]): string | undefined {
  const commandWords = new Set(["run", "status", "watch", "project", "open", "list"]);
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === undefined) continue;
    if (value.startsWith("--")) {
      index += 1;
      continue;
    }
    if (commandWords.has(value)) continue;
    return value;
  }
  return undefined;
}

function isDecision(value: string): value is "approve" | "deny" | "confirmed" | "rejected" | "edited" | "expired" {
  return value === "approve" || value === "deny" || value === "confirmed" || value === "rejected" || value === "edited" || value === "expired";
}

function isCliConfig(value: unknown): value is WaggleCliConfig {
  return isRecord(value);
}

function isProjectBinding(value: unknown): value is ProjectBinding {
  return isRecord(value);
}

function readString(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) return undefined;
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readJsonObject(value: unknown, key: string): JsonObject | undefined {
  if (!isRecord(value)) return undefined;
  const found = value[key];
  return isJsonObject(found) ? found : undefined;
}

function isJsonObject(value: unknown): value is JsonObject {
  return isRecord(value) && Object.values(value).every(isJsonValue);
}

function isJsonValue(value: unknown): boolean {
  if (value === null) return true;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.every(isJsonValue);
  return isJsonObject(value);
}

function jsonRecordOrEmpty(value: unknown): JsonObject {
  return isJsonObject(value) ? value : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function printHelp(): void {
  console.log(`waggle <command>

Commands:
  waggle                         Start chat-lite for the current project
  waggle <path>                  Start chat-lite for a local project path
  waggle doctor                  Check server/runtime/model/worker compatibility
  waggle serve                   Start a local Control Plane HTTP server
  waggle init [--project <path>] Create WAGGLE.md and .waggle/project.json
  waggle project list            List projects
  waggle project open <path|id>  Create/open a project
  waggle run "task" --package <agentPackageId> [--trace] [--permission]
  waggle run status <runId>
  waggle run watch <runId>
  waggle trace <runId>
  waggle permission <runId>
  waggle confirm <runId> [--confirmation <id> --decision approve|deny]

Flags:
  --server <url>                 Control Plane HTTP URL
  --token <token>                Bearer token
  --project <path>               Local project path
  --project-id <projectId>       Existing project id
  --package <agentPackageId>     AgentPackage id
  --format text|json|ndjson      Output format
  --stream sse|polling           Event transport preference
  --non-interactive              Stop with pending confirmation instead of prompting
  --auto-deny                    Deny pending confirmations without prompting
  --no-sidecar                   Do not auto-start localhost Control Plane

Transport: HTTP-first. Local mode targets a localhost Control Plane sidecar, not embedded fetch.`);
}
