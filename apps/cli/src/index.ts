#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import type { CreateProjectRequest, JsonObject } from "@crewbeelab/waggle-sdk/contracts";
import { createWaggleInteractiveClient, type ClientProjectRef, type WaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";
import { createLocalProjectRef } from "@crewbeelab/waggle-sdk/node";
import type { RunViewState } from "@crewbeelab/waggle-sdk/view";
import { ensureLocalControlPlaneSidecar, serveLocalControlPlane } from "./local-control-plane-sidecar.js";
import { globalConfigPath, localAuthPath, projectModelConfigTemplate, readResolvedCliModelConfig, redactRunModelRequest, resolveProjectRoot, writeProviderEnvCredential, writeProviderLocalApiKey, writeUserModelSelection } from "./model-config.js";
import { readCliConfig, readProjectBinding, writeProjectBinding } from "./project-binding-store.js";
import { handlePendingRunConfirmations } from "./run-confirmation-flow.js";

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

if (isDirectCliExecution()) {
  runCliMain(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`waggle: ${message}`);
    process.exitCode = 1;
  });
}

export async function runCliMain(argv: readonly string[]): Promise<void> {
  const command = argv[0] ?? "chat";
  if (command === "help" || command === "--help" || command === "-h") return printHelp();
  if (command === "doctor") return doctor(parseOptions(argv.slice(1)));
  if (command === "init") return initProject(parseOptions(argv.slice(1)));
  if (command === "serve") return serve(parseOptions(argv.slice(1)));
  if (command === "connect") return connectCommand(argv.slice(1));
  if (command === "models") return modelsCommand(argv.slice(1));
  if (command === "project") return projectCommand(argv.slice(1));
  if (command === "sessions") return sessionsCommand(argv.slice(1));
  if (command === "run") return runCommand(argv.slice(1));
  if (command === "trace") return showTrace(argv.slice(1));
  if (command === "evidence") return showEvidence(argv.slice(1));
  if (command === "permission") return showPermission(argv.slice(1));
  if (command === "confirm") return confirm(argv.slice(1));
  if (command === "chat") return chat(parseOptions(argv.slice(1)));
  if (!command.startsWith("-")) return chat(parseOptions(["--project", command, ...argv.slice(1)]));
  printHelp();
}

function isDirectCliExecution(): boolean {
  return process.argv[1] === fileURLToPath(import.meta.url);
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
  await serveLocalControlPlane(options.server);
}

function initProject(options: CliOptions): void {
  const projectRoot = resolve(options.project ?? process.cwd());
  const waggleDir = join(projectRoot, ".waggle");
  if (!existsSync(waggleDir)) mkdirSync(waggleDir, { recursive: true });
  const waggleMd = join(projectRoot, "WAGGLE.md");
  if (!existsSync(waggleMd)) {
    writeFileSync(waggleMd, "# Project Instructions\n\n## Project Goal\n\n## Architecture Notes\n\n## Important Files\n\n## Test Commands\n\n## Safety Notes\n\n## Do Not Touch\n", "utf8");
  }
  const waggleJson = join(projectRoot, "waggle.json");
  if (!existsSync(waggleJson)) {
    writeFileSync(waggleJson, JSON.stringify(projectModelConfigTemplate(), null, 2), "utf8");
  }
  writeProjectBinding(projectRoot, {
    ...readProjectBinding(projectRoot),
    localProjectRoot: projectRoot,
    controlPlaneUrl: options.server
  });
  console.log(`Initialized Waggle project at ${projectRoot}`);
}

async function connectCommand(argv: readonly string[]): Promise<void> {
  const providerId = firstPositional(argv);
  if (providerId === undefined) throw new Error("missing provider id. Usage: waggle connect <providerId> --env <API_KEY_ENV> [--base-url <url>]");
  const envKey = readFlag(argv, "--env") ?? readFlag(argv, "--env-key");
  const baseURL = readFlag(argv, "--base-url");
  const apiKey = readFlag(argv, "--api-key");
  const apiKeyFile = readFlag(argv, "--api-key-file");
  const apiKeyStdin = argv.includes("--api-key-stdin");
  const credentialSources = [envKey, apiKey, apiKeyFile, apiKeyStdin ? "stdin" : undefined].filter((value) => value !== undefined);
  if (credentialSources.length === 0) throw new Error("Use --env <API_KEY_ENV>, --api-key-file <path>, --api-key-stdin, or --api-key <key>. Config files never store raw keys; local keys are stored in local auth fallback.");
  if (credentialSources.length > 1) throw new Error("Use only one credential source: --env, --api-key-file, --api-key-stdin, or --api-key");
  if (envKey !== undefined) {
    writeProviderEnvCredential({ providerId, envKey, ...(baseURL === undefined ? {} : { baseURL }) });
    console.log(`Connected ${providerId} via {env:${envKey}} in ${globalConfigPath()}`);
    return;
  }
  const localApiKey = apiKeyFile !== undefined ? readApiKeyFile(apiKeyFile) : apiKeyStdin ? readApiKeyFromStdin() : apiKey;
  if (localApiKey === undefined || localApiKey.length === 0) throw new Error("provider API key is empty");
  writeProviderLocalApiKey({ providerId, apiKey: localApiKey, ...(baseURL === undefined ? {} : { baseURL }) });
  console.log(`Connected ${providerId} via local auth fallback ${localAuthPath()}; config stores only {waggle_auth:${providerId}}`);
}

async function modelsCommand(argv: readonly string[]): Promise<void> {
  const subcommand = argv[0]?.startsWith("-") ? "list" : argv[0] ?? "list";
  const args = subcommand === "list" && argv[0]?.startsWith("-") ? argv : argv.slice(1);
  const options = parseOptions(args);
  const projectRoot = resolveProjectRoot(options.project);
  if (subcommand === "list") {
    const resolved = readResolvedCliModelConfig(projectRoot);
    return printJsonOrText(options.format, { configPath: globalConfigPath(), authPath: localAuthPath(), projectRoot, sources: resolved.sources, model: resolved.config.model, small_model: resolved.config.small_model, providers: Object.keys(resolved.config.provider ?? {}), modelRequest: redactRunModelRequest(resolved.modelRequest) });
  }
  if (subcommand === "use") {
    const model = firstPositional(args);
    if (model === undefined) throw new Error("missing model ref. Usage: waggle models use <provider/model>");
    writeUserModelSelection({ model });
    console.log(`Default model set to ${model} in ${globalConfigPath()}`);
    return;
  }
  if (subcommand === "use-small") {
    const smallModel = firstPositional(args);
    if (smallModel === undefined) throw new Error("missing small model ref. Usage: waggle models use-small <provider/model>");
    writeUserModelSelection({ smallModel });
    console.log(`Small model set to ${smallModel} in ${globalConfigPath()}`);
    return;
  }
  if (subcommand === "doctor") {
    const resolved = readResolvedCliModelConfig(projectRoot);
    return printJsonOrText(options.format, { status: resolved.modelRequest === undefined ? "no_model_config" : "ok", rawKeysInConfigAllowed: false, sources: resolved.sources, modelRequest: redactRunModelRequest(resolved.modelRequest) });
  }
  throw new Error(`unknown models command: ${subcommand}`);
}

async function projectCommand(argv: readonly string[]): Promise<void> {
  const subcommand = argv[0]?.startsWith("-") ? "list" : argv[0] ?? "list";
  const options = parseOptions(subcommand === "list" && argv[0]?.startsWith("-") ? argv : argv.slice(1));
  const prepared = await prepareClient(options);
  try {
    const client = prepared.client;
    if (subcommand === "list") return printJsonOrText(options.format, await client.listProjects());
    if (subcommand === "create" || subcommand === "upsert") {
      const request = createProjectRequestFromArgs(argv.slice(1), options);
      const response = subcommand === "create" ? await client.sdk.projects.create(request) : await client.sdk.projects.upsert(request);
      const project = response.project;
      if (request.filesystem?.driver === "process_local" && request.filesystem.rootRef !== undefined) writeProjectBinding(resolve(request.filesystem.rootRef), { projectId: project.projectId, localProjectRoot: resolve(request.filesystem.rootRef), controlPlaneUrl: options.server });
      return printJsonOrText(options.format, response);
    }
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

async function sessionsCommand(argv: readonly string[]): Promise<void> {
  const subcommand = argv[0]?.startsWith("-") ? "list" : argv[0] ?? "list";
  const options = parseOptions(subcommand === "list" && argv[0]?.startsWith("-") ? argv : argv.slice(1));
  if (subcommand !== "list") throw new Error(`unknown sessions command: ${subcommand}`);
  const prepared = await prepareClient(options);
  try {
    const projectId = options.projectId ?? (await resolveProjectForOptions(prepared.client, options)).projectId;
    return printJsonOrText(options.format, await prepared.client.sdk.projects.listSessions(projectId));
  } finally {
    prepared.dispose();
  }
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
    const resolvedModel = readResolvedCliModelConfig(resolveProjectRoot(options.project));
    const run = await client.createRun({ projectId: project.projectId, agentPackageId, actorRef: options.actor, input: { message: task, task, client: "waggle-cli" }, ...(resolvedModel.modelRequest === undefined ? {} : { modelRequest: resolvedModel.modelRequest }), idempotencyKey: `cli_${Date.now()}` });
    emit(options, { type: "run.created", runId: run.runId, projectId: project.projectId, status: run.status });
    if (options.execute) await client.executeRun(run.runId);

    const handledConfirmations = new Set<string>();
    if (options.streamMode === "polling" || options.streamMode === "sse") {
      for await (const state of client.watchRun(run.runId)) {
        renderState(options, state);
        const confirmationAction = await handlePendingRunConfirmations({ client, options, runId: run.runId, handledConfirmations, emit: (value) => emit(options, value) });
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
      const confirmationAction = await handlePendingRunConfirmations({ client: prepared.client, options, runId, handledConfirmations, emit: (value) => emit(options, value) });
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

async function showEvidence(argv: readonly string[]): Promise<void> {
  const runId = firstPositional(argv);
  if (runId === undefined) throw new Error("missing runId");
  await showRunEvidence(parseOptions(argv), runId, "evidence");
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

async function showRunEvidence(options: CliOptions, runId: string, kind: "trace" | "permission" | "evidence"): Promise<void> {
  const prepared = await prepareClient(options);
  try {
    await showRunEvidenceWithClient(prepared.client, options, runId, kind);
  } finally {
    prepared.dispose();
  }
}

async function showRunEvidenceWithClient(client: WaggleInteractiveClient, options: CliOptions, runId: string, kind: "trace" | "permission" | "evidence"): Promise<void> {
  if (kind === "evidence") return printJsonOrText(options.format, await client.sdk.runs.evidence(runId));
  const evidence = await client.fetchEvidence(runId);
  printJsonOrText(options.format, kind === "trace" ? evidence.trace : { boundary: evidence.boundary, permissions: evidence.permissions, permissionDecisions: evidence.permissionDecisions, confirmations: evidence.confirmations });
}

function createProjectRequestFromArgs(argv: readonly string[], options: CliOptions): CreateProjectRequest {
  const rootPath = readFlag(argv, "--root-path") ?? options.project ?? firstPositional(argv);
  const templateId = readFlag(argv, "--template") ?? "desktop-default";
  const displayName = readFlag(argv, "--display-name") ?? (rootPath === undefined ? undefined : basename(resolve(rootPath))) ?? readFlag(argv, "--external-ref") ?? "Waggle Project";
  const externalRef = readFlag(argv, "--external-ref");
  const provider = readFlag(argv, "--external-provider");
  const tenantRef = readFlag(argv, "--tenant-ref");
  const projectRef = readFlag(argv, "--project-ref");
  const filesystem = rootPath === undefined ? undefined : { driver: "process_local" as const, placement: "desktop_local" as const, rootRef: resolve(rootPath), displayPath: resolve(rootPath), accessMode: "staged_write" as const, shellMode: "ask" as const };
  return {
    displayName,
    templateId,
    ...(externalRef === undefined ? {} : { externalRef }),
    ...(externalRef === undefined && provider === undefined && tenantRef === undefined && projectRef === undefined ? {} : { external: { ...(provider === undefined ? {} : { provider }), ...(tenantRef === undefined ? {} : { tenantRef }), ...(projectRef === undefined ? {} : { projectRef }), ...(externalRef === undefined ? {} : { externalRef }) } }),
    ...(filesystem === undefined ? {} : { filesystem })
  };
}

async function resolveProjectForOptions(client: WaggleInteractiveClient, options: CliOptions) {
  if (options.projectId !== undefined) return client.resolveProject({ projectId: options.projectId });
  const projectRoot = resolve(options.project ?? process.cwd());
  const binding = readProjectBinding(projectRoot);
  if (binding?.projectId !== undefined && binding.controlPlaneUrl === options.server) return client.resolveProject({ projectId: binding.projectId });
  const local = createLocalProjectRef(projectRoot, basename(projectRoot));
  const ref: ClientProjectRef = { displayName: local.displayName, templateId: local.templateId, filesystem: local.filesystem };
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
  const sidecar = await ensureLocalControlPlaneSidecar({ server: options.server, enabled: options.sidecar });
  return { client: createInteractiveClient(options), sidecarStarted: sidecar.started, dispose: sidecar.dispose };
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

function readApiKeyFile(path: string): string {
  return readFileSync(resolve(path), "utf8").trim();
}

function readApiKeyFromStdin(): string {
  return readFileSync(0, "utf8").trim();
}

function firstPositional(argv: readonly string[]): string | undefined {
  const commandWords = new Set(["run", "status", "watch", "project", "open", "list", "create", "upsert", "sessions", "evidence"]);
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === undefined) continue;
    if (value.startsWith("--")) {
      index += flagConsumesValue(value) ? 1 : 0;
      continue;
    }
    if (commandWords.has(value)) continue;
    return value;
  }
  return undefined;
}

function flagConsumesValue(flag: string): boolean {
  return flag !== "--trace" && flag !== "--permission" && flag !== "--execute" && flag !== "--non-interactive" && flag !== "--auto-deny" && flag !== "--no-sidecar";
}

function isDecision(value: string): value is "approve" | "deny" | "confirmed" | "rejected" | "edited" | "expired" {
  return value === "approve" || value === "deny" || value === "confirmed" || value === "rejected" || value === "edited" || value === "expired";
}

function printHelp(): void {
  console.log(`waggle <command>

Commands:
  waggle                         Start chat-lite for the current project
  waggle <path>                  Start chat-lite for a local project path
  waggle doctor                  Check server/runtime/model/worker compatibility
  waggle connect <provider> --env <KEY_ENV>
  waggle connect <provider> --api-key-file <path>
  waggle connect <provider> --api-key-stdin
  waggle models list|use|use-small|doctor
  waggle serve                   Start a local Control Plane HTTP server
  waggle init [--project <path>] Create WAGGLE.md, waggle.json, and .waggle/project.json
  waggle project list            List projects
  waggle project create [path]    Create a Project through the Control Plane
  waggle project upsert [path]    Idempotently create/update a Project
  waggle project open <path|id>  Create/open a project
  waggle sessions list            List sessions for the current Project
  waggle run "task" --package <agentPackageId> [--trace] [--permission]
  waggle run status <runId>
  waggle run watch <runId>
  waggle trace <runId>
  waggle evidence <runId>
  waggle permission <runId>
  waggle confirm <runId> [--confirmation <id> --decision approve|deny]

Flags:
  --server <url>                 Control Plane HTTP URL
  --token <token>                Bearer token
  --project <path>               Local project path
  --project-id <projectId>       Existing project id
  --package <agentPackageId>     AgentPackage id
  --display-name <name>           Project display name for create/upsert
  --template <templateId>          Project creation recipe, e.g. desktop-default
  --external-ref <ref>            External idempotency reference for upsert
  --external-provider <provider>  External product/provider id
  --root-path <path>              Bind waggle.filesystem to a process-local root
  --env <API_KEY_ENV>             Store LLM provider env credential reference
  --api-key <key>                 Store LLM provider key in local auth fallback
  --api-key-file <path>           Read provider key from a local file and store via auth fallback
  --api-key-stdin                 Read provider key from stdin and store via auth fallback
  --base-url <url>                Provider base URL for waggle connect
  --format text|json|ndjson      Output format
  --stream sse|polling           Event transport preference
  --non-interactive              Stop with pending confirmation instead of prompting
  --auto-deny                    Deny pending confirmations without prompting
  --no-sidecar                   Do not auto-start localhost Control Plane

Transport: HTTP-first. Local mode targets a localhost Control Plane sidecar, not embedded fetch.`);
}
