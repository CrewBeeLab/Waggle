#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { JsonObject } from "@waggle-ai/sdk/contracts";
import { createWaggleInteractiveClient } from "@waggle-ai/sdk/interactive";
import type { RunViewState } from "@waggle-ai/sdk/view";

interface CliOptions {
  readonly server: string;
  readonly project?: string;
  readonly projectId?: string;
  readonly packageId?: string;
  readonly actor: string;
  readonly format: "text" | "json" | "ndjson";
  readonly trace: boolean;
  readonly permission: boolean;
  readonly execute: boolean;
  readonly nonInteractive: boolean;
}

const defaultServerUrl = process.env.WAGGLE_SERVER_URL ?? "http://127.0.0.1:8787";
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
  if (command === "run") return runTask(argv.slice(1));
  if (command === "trace") return showTrace(argv.slice(1));
  if (command === "permission") return showPermission(argv.slice(1));
  if (command === "confirm") return confirm(argv.slice(1));
  if (command === "chat") return printChatPlaceholder();
  if (!command.startsWith("-")) return runTask(argv);
  printHelp();
}

async function doctor(options: CliOptions): Promise<void> {
  const core = createWaggleInteractiveClient({ apiBaseUrl: options.server, stream: { preferred: "polling" } });
  const [bootstrap, compatibility] = await Promise.all([core.bootstrap(), core.compatibility()]);
  printJsonOrText(options.format, {
    server: options.server,
    bootstrap,
    compatibility,
    transport: "http_first_sidecar_local_embedded_later"
  });
}

function initProject(options: CliOptions): void {
  const projectRoot = resolve(options.project ?? process.cwd());
  const waggleDir = join(projectRoot, ".waggle");
  if (!existsSync(waggleDir)) mkdirSync(waggleDir, { recursive: true });
  const waggleMd = join(projectRoot, "WAGGLE.md");
  if (!existsSync(waggleMd)) {
    writeFileSync(waggleMd, "# Project Instructions\n\n## Project Goal\n\n## Architecture Notes\n\n## Important Files\n\n## Test Commands\n\n## Safety Notes\n\n## Do Not Touch\n", "utf8");
  }
  const configPath = join(waggleDir, "project.json");
  if (!existsSync(configPath)) {
    writeFileSync(configPath, JSON.stringify({ localProjectRoot: projectRoot, controlPlaneUrl: options.server, createdAt: new Date().toISOString() }, null, 2), "utf8");
  }
  console.log(`Initialized Waggle project at ${projectRoot}`);
}

async function runTask(argv: readonly string[]): Promise<void> {
  const task = firstPositional(argv);
  if (task === undefined) throw new Error("missing task. Usage: waggle run \"task\" --package <agentPackageId>");
  const options = parseOptions(argv);
  const agentPackageId = options.packageId ?? process.env.WAGGLE_AGENT_PACKAGE_ID;
  if (agentPackageId === undefined) throw new Error("missing --package <agentPackageId> or WAGGLE_AGENT_PACKAGE_ID");

  const projectRoot = resolve(options.project ?? process.cwd());
  const core = createWaggleInteractiveClient({ apiBaseUrl: options.server, stream: { preferred: "sse", pollingIntervalMs: 750 } });
  const project = options.projectId === undefined
    ? await core.resolveProject({ displayName: basename(projectRoot), kind: "coding_project", source: { type: "local_fs", rootPath: projectRoot } })
    : await core.resolveProject({ projectId: options.projectId });
  const run = await core.createRun({ projectId: project.projectId, agentPackageId, actorRef: options.actor, input: { task, client: "waggle-cli" }, idempotencyKey: `cli_${Date.now()}` });
  emit(options, { type: "run.created", runId: run.runId, projectId: project.projectId, status: run.status });
  if (options.execute) await core.executeRun(run.runId);

  for await (const state of core.watchRun(run.runId)) {
    renderState(options, state);
    if (state.completed) break;
  }
  if (options.trace) await showRunEvidence(options, run.runId, "trace");
  if (options.permission) await showRunEvidence(options, run.runId, "permission");
}

async function showTrace(argv: readonly string[]): Promise<void> {
  const runId = argv[0];
  if (runId === undefined) throw new Error("missing runId");
  await showRunEvidence(parseOptions(argv.slice(1)), runId, "trace");
}

async function showPermission(argv: readonly string[]): Promise<void> {
  const runId = argv[0];
  if (runId === undefined) throw new Error("missing runId");
  await showRunEvidence(parseOptions(argv.slice(1)), runId, "permission");
}

async function confirm(argv: readonly string[]): Promise<void> {
  const runId = argv[0];
  if (runId === undefined) throw new Error("missing runId");
  const options = parseOptions(argv.slice(1));
  const proposalId = readFlag(argv, "--proposal") ?? readFlag(argv, "--confirmation");
  if (proposalId === undefined) throw new Error("missing --proposal <proposalId>");
  const decision = readFlag(argv, "--decision") ?? "approve";
  if (!isDecision(decision)) throw new Error(`unsupported decision: ${decision}`);
  const core = createWaggleInteractiveClient({ apiBaseUrl: options.server });
  const result = await core.decideConfirmation(runId, proposalId, { decision, confirmedBy: options.actor });
  printJsonOrText(options.format, result);
}

async function showRunEvidence(options: CliOptions, runId: string, kind: "trace" | "permission"): Promise<void> {
  const core = createWaggleInteractiveClient({ apiBaseUrl: options.server });
  const evidence = await core.fetchEvidence(runId);
  printJsonOrText(options.format, kind === "trace" ? evidence.trace : { boundary: evidence.boundary, permissions: evidence.permissions, permissionDecisions: evidence.permissionDecisions, confirmations: evidence.confirmations });
}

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
  if (format === "ndjson" || format === "json") console.log(JSON.stringify(value, null, format === "json" ? 2 : 0));
  else console.log(JSON.stringify(value, null, 2));
}

function parseOptions(argv: readonly string[]): CliOptions {
  const project = readFlag(argv, "--project");
  const projectId = readFlag(argv, "--project-id");
  const packageId = readFlag(argv, "--package");
  return {
    server: readFlag(argv, "--server") ?? defaultServerUrl,
    actor: readFlag(argv, "--actor") ?? defaultActor,
    format: readFormat(readFlag(argv, "--format")),
    trace: argv.includes("--trace"),
    permission: argv.includes("--permission"),
    execute: !argv.includes("--no-execute"),
    nonInteractive: argv.includes("--non-interactive"),
    ...(project === undefined ? {} : { project }),
    ...(projectId === undefined ? {} : { projectId }),
    ...(packageId === undefined ? {} : { packageId })
  };
}

function readFormat(value: string | undefined): CliOptions["format"] {
  return value === "json" || value === "ndjson" ? value : "text";
}

function readFlag(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  const value = index < 0 ? undefined : argv[index + 1];
  return value === undefined || value.startsWith("--") ? undefined : value;
}

function firstPositional(argv: readonly string[]): string | undefined {
  const values = argv.filter((value, index) => {
    if (value.startsWith("--")) return false;
    const previous = argv[index - 1];
    return previous === undefined || !previous.startsWith("--");
  });
  return values[0] === "run" ? values[1] : values[0];
}

function isDecision(value: string): value is "approve" | "deny" | "confirmed" | "rejected" | "edited" | "expired" {
  return value === "approve" || value === "deny" || value === "confirmed" || value === "rejected" || value === "edited" || value === "expired";
}

function printHelp(): void {
  console.log("waggle <command>\n\nCommands:\n  doctor\n  init [--project <path>]\n  run \"task\" --package <agentPackageId> [--trace] [--permission]\n  trace <runId>\n  permission <runId>\n  confirm <runId> --proposal <proposalId> --decision approve|deny\n\nTransport: HTTP-first. Local mode should target a localhost Control Plane sidecar, not embedded fetch.");
}

function printChatPlaceholder(): void {
  console.log("Waggle chat-lite is not interactive yet. Use: waggle run \"task\" --package <agentPackageId>");
}
