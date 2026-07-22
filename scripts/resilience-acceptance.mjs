import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  assertPrivacySafeResilienceReport,
  classifyResilienceRequest,
  createExpiredAttentionCursor,
  parseOutageDurations,
  resilienceReadGroups,
  sequenceSummary
} from "./resilience-acceptance-support.mjs";

const execFileAsync = promisify(execFile);
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const terminalStatuses = new Set(["succeeded", "failed", "cancelled", "expired"]);
const terminalEventTypes = new Set(["run.succeeded", "run.failed", "run.cancelled", "run.expired"]);
const options = parseArgs(process.argv.slice(2));
const batchLabel = new Date().toISOString().replace(/[:.]/gu, "-");
const outputDirectory = path.resolve(options.outputDirectory ?? path.join(repositoryRoot, ".waggle", "resilience", batchLabel));
const checks = [];
const raw = {};
let proxy;
let cleanup = emptyCleanup();
let report;
const outageBuckets = [];
let retentionBaselineCount = 0;
let executeIntents = 0;
let terminalStatus = "not_observed";
let eventSummary = { count: 0, duplicateCount: 0, gapCount: 0, maximum: 0 };
let duplicateSideEffects = 0;

try {
  await mkdir(outputDirectory, { recursive: true });
  const containerId = await verifyIsolatedDevelopmentDeployment();
  check("isolated_development_postgres", true);
  await assertReady();
  check("service_ready", true);
  proxy = await createFaultProxy(options.baseUrl);

  const project = await createAcceptanceProject();
  raw.projectId = project.projectId ?? project.id;

  const seed = await createRun("retention-seed");
  await executeRun(seed.runId ?? seed.id, "retention-seed");
  await waitForTerminal(seed.runId ?? seed.id);
  const attentionBaseline = await api("/waggle/v1/attention?limit=100");
  retentionBaselineCount = attentionBaseline.items?.length ?? 0;
  const earliestCursor = attentionBaseline.retention?.earliestCursor;
  check("retained_attention_baseline", attentionBaseline.items?.length > 0 && typeof earliestCursor === "string");
  const expiredCursor = createExpiredAttentionCursor(earliestCursor);
  const expired = await api(`/waggle/v1/attention?afterCursor=${encodeURIComponent(expiredCursor)}`, { expected: [410] });
  check("attention_cursor_expired_410", expired.error === "attention_cursor_expired" && expired.earliestCursor === earliestCursor);
  const retainedReplay = await api("/waggle/v1/attention?limit=100");
  check("retained_attention_replay", retainedReplay.items?.length === attentionBaseline.items?.length);

  const target = await createRun("authority-target");
  raw.runId = target.runId ?? target.id;
  raw.sessionId = target.sessionId;
  const accepted = await api(`/waggle/v1/runs/${encodeURIComponent(raw.runId)}`);
  check("target_run_accepted", accepted.status === "worker_scheduled");
  const beforeEvents = await readTrace(raw.runId);

  for (const durationSeconds of options.outageDurations) {
    outageBuckets.push(await exerciseOutage(raw.runId, durationSeconds));
  }

  const afterOutages = await api(`/waggle/v1/runs/${encodeURIComponent(raw.runId)}`);
  check("accepted_run_preserved_during_outages", afterOutages.status === "worker_scheduled");
  check("client_mutation_attempts_zero", proxy.metrics.mutationAttempts === 0);

  executeIntents += 1;
  await executeRun(raw.runId, "authority-target");
  const terminal = await waitForTerminal(raw.runId);
  terminalStatus = terminal.status;
  const afterEvents = await readTrace(raw.runId);
  eventSummary = sequenceSummary(afterEvents);
  const terminalEvents = afterEvents.filter((event) => terminalEventTypes.has(event.type));
  const beforeSequences = new Set(beforeEvents.map((event) => event.sequence));
  check("accepted_events_persisted", beforeEvents.every((event) => beforeSequences.has(event.sequence) && afterEvents.some((candidate) => candidate.sequence === event.sequence)));
  check("event_sequence_contiguous_unique", eventSummary.gapCount === 0 && eventSummary.duplicateCount === 0);
  check("single_authoritative_terminal", terminalStatuses.has(terminal.status) && terminalEvents.length === 1);
  const evidence = await api(`/waggle/v1/runs/${encodeURIComponent(raw.runId)}/evidence`);
  duplicateSideEffects = duplicateRecordCount([...(evidence.toolCalls ?? []), ...(evidence.workspaceOperations ?? [])]);
  check("duplicate_side_effects_zero", duplicateSideEffects === 0);

  cleanup = await cleanupProject();
  check("resource_cleanup", cleanup.sessionsActive === 0 && cleanup.runsActive === 0 && cleanup.workspacesActive === 0 && cleanup.projectArchived);
  report = buildReport({
    accepted: checks.every((item) => item.passed),
    outageBuckets,
    eventSummary,
    terminalStatus,
    executeIntents,
    duplicateSideEffects,
    retentionBaselineCount
  });
  void containerId;
} catch {
  if (raw.projectId !== undefined) cleanup = await cleanupProject().catch(() => emptyCleanup());
  checks.push({ name: "runner_completed", passed: false });
  report = buildReport({ accepted: false, outageBuckets, eventSummary, terminalStatus, executeIntents, duplicateSideEffects, retentionBaselineCount });
  process.exitCode = 1;
} finally {
  await proxy?.close();
  const safeReport = assertPrivacySafeResilienceReport(report);
  await writeFile(path.join(outputDirectory, "report.json"), `${JSON.stringify(safeReport, null, 2)}\n`, "utf8");
  await writeFile(path.join(outputDirectory, "report.md"), renderMarkdown(safeReport), "utf8");
  process.stdout.write(`WCP-RESILIENCE-002 ${safeReport.accepted ? "accepted" : "failed"}; report=${path.join(outputDirectory, "report.json")}\n`);
}

async function verifyIsolatedDevelopmentDeployment() {
  const found = await command("docker", ["ps", "--filter", `label=com.docker.compose.project=${options.composeProject}`, "--filter", "label=com.docker.compose.service=control-plane", "--format", "{{.ID}}"]);
  const containerIds = found.stdout.trim().split(/\s+/u).filter(Boolean);
  if (containerIds.length !== 1) throw new Error("isolated_control_plane_not_found");
  const containerId = containerIds[0];
  const inspected = await command("docker", ["exec", containerId, "node", "-e", "process.stdout.write(JSON.stringify({deployment:process.env.WAGGLE_DEPLOYMENT_ENV,profile:process.env.WAGGLE_PROFILE,storage:process.env.WAGGLE_STORAGE_DRIVER,adapter:process.env.WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER}))"]);
  const environment = JSON.parse(inspected.stdout);
  if (environment.deployment !== "development" || environment.profile !== "developer-lite" || environment.storage !== "postgres" || environment.adapter !== "local-mock") {
    throw new Error("unsafe_acceptance_deployment");
  }
  return containerId;
}

async function assertReady() {
  const [health, doctor, compatibility] = await Promise.all([
    api("/waggle/v1/health"),
    api("/waggle/v1/doctor"),
    api("/waggle/v1/compatibility")
  ]);
  if (health.status !== "ok" || doctor.status !== "ok" || compatibility.status !== "compatible") throw new Error("service_not_ready");
  if (health.storage?.driver !== "postgres" || health.storage?.profile !== "developer-lite") throw new Error("unexpected_storage_profile");
}

async function createAcceptanceProject() {
  const response = await api("/waggle/v1/projects", {
    method: "POST",
    expected: [201],
    body: {
      displayName: "WCP Resilience Acceptance",
      externalRef: `resilience:${batchLabel}`,
      external: { provider: "wcp-resilience", tenantRef: "isolated", projectRef: batchLabel },
      templateId: "desktop-default",
      filesystem: { driver: "managed_workspace", accessMode: "read_only", shellMode: "deny" },
      policy: { maxRunDurationSeconds: 1800 }
    }
  });
  return response.project ?? response;
}

async function createRun(caseName) {
  return api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/runs`, {
    method: "POST",
    expected: [201],
    body: {
      actorRef: "wcp-resilience-acceptance",
      input: { message: "Complete one deterministic acceptance turn without external model access." },
      idempotencyKey: `wcp-resilience-${batchLabel}-${caseName}`
    }
  });
}

async function executeRun(runId, caseName) {
  return api(`/waggle/v1/runs/${encodeURIComponent(runId)}/execute`, {
    method: "POST",
    expected: [200],
    timeoutMs: 60_000,
    body: { workerId: `worker_wcp_resilience_${caseName}`, poolId: "pool_wcp_resilience" }
  });
}

async function waitForTerminal(runId) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const run = await api(`/waggle/v1/runs/${encodeURIComponent(runId)}`);
    if (terminalStatuses.has(run.status)) return run;
    await sleep(200);
  }
  throw new Error("terminal_timeout");
}

async function readTrace(runId) {
  const response = await api(`/waggle/v1/runs/${encodeURIComponent(runId)}/trace`);
  return response.events ?? [];
}

async function exerciseOutage(runId, durationSeconds) {
  proxy.setOutage(true);
  const statusCounts = Object.fromEntries(resilienceReadGroups.map((group) => [group, { status503: 0, other: 0 }]));
  const paths = {
    events: `/waggle/v1/runs/${encodeURIComponent(runId)}/events?limit=100`,
    attention: "/waggle/v1/attention?limit=100",
    active_tasks: "/waggle/v1/active-tasks?limit=100"
  };
  const deadline = Date.now() + durationSeconds * 1000;
  do {
    const statuses = await Promise.all(resilienceReadGroups.map((group) => requestStatus(proxy.baseUrl, paths[group])));
    statuses.forEach((status, index) => {
      const bucket = statusCounts[resilienceReadGroups[index]];
      if (status === 503) bucket.status503 += 1;
      else bucket.other += 1;
    });
    await sleep(Math.min(options.pollIntervalMs, Math.max(0, deadline - Date.now())));
  } while (Date.now() < deadline);
  proxy.setOutage(false);
  const recoveryStartedAt = Date.now();
  const recoveredStatuses = await Promise.all(resilienceReadGroups.map((group) => requestStatus(proxy.baseUrl, paths[group])));
  const recoveryLatencyMs = Date.now() - recoveryStartedAt;
  const recovered = recoveredStatuses.every((status) => status === 200);
  check(`outage_${durationSeconds}s_returns_503`, Object.values(statusCounts).every((counts) => counts.status503 > 0 && counts.other === 0));
  check(`outage_${durationSeconds}s_recovers`, recovered);
  await sleep(options.recoveryIntervalMs);
  return { durationSeconds, statusCounts, recovered, recoveryLatencyMs };
}

async function cleanupProject() {
  const result = emptyCleanup();
  if (raw.projectId === undefined) return result;
  const sessions = await api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/sessions`);
  for (const session of sessions.sessions ?? []) {
    const sessionId = session.sessionId ?? session.id;
    if (session.status !== "archived") await api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/sessions/${encodeURIComponent(sessionId)}/archive`, { method: "POST", body: {} });
  }
  await api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/archive`, { method: "POST", body: {} });
  result.projectArchived = true;
  const [postSessions, workspaces, activeTasks] = await Promise.all([
    api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/sessions`),
    api(`/waggle/v1/dev/projects/${encodeURIComponent(raw.projectId)}/workspace`),
    api("/waggle/v1/active-tasks?limit=100")
  ]);
  result.sessionsActive = (postSessions.sessions ?? []).filter((session) => session.status !== "archived").length;
  result.workspacesActive = (workspaces.workspaces ?? []).filter((workspace) => workspace.status === "active").length;
  result.runsActive = (activeTasks.items ?? []).length;
  return result;
}

async function createFaultProxy(upstreamBaseUrl) {
  let outage = false;
  const metrics = { mutationAttempts: 0 };
  const server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", upstreamBaseUrl);
      const group = classifyResilienceRequest(request.method ?? "GET", requestUrl.pathname);
      if (group === "mutation") metrics.mutationAttempts += 1;
      if (outage && resilienceReadGroups.includes(group)) {
        response.writeHead(503, { "content-type": "application/json", "retry-after": "1" });
        response.end('{"error":"resilience_read_path_unavailable"}');
        return;
      }
      const upstream = await fetch(requestUrl, { method: request.method, signal: AbortSignal.timeout(10_000) });
      const body = Buffer.from(await upstream.arrayBuffer());
      response.writeHead(upstream.status, { "content-type": upstream.headers.get("content-type") ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(502, { "content-type": "application/json" });
      response.end('{"error":"resilience_proxy_upstream_failed"}');
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("proxy_address_unavailable");
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    metrics,
    setOutage(value) { outage = value; },
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

async function requestStatus(baseUrl, pathname) {
  try {
    return (await fetch(new URL(pathname, baseUrl), { signal: AbortSignal.timeout(10_000) })).status;
  } catch {
    return 0;
  }
}

async function api(pathname, input = {}) {
  const response = await fetch(new URL(pathname, options.baseUrl), {
    method: input.method ?? "GET",
    headers: input.body === undefined ? {} : { "content-type": "application/json" },
    ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    signal: AbortSignal.timeout(input.timeoutMs ?? 30_000)
  });
  const expected = input.expected ?? [200];
  if (!expected.includes(response.status)) throw new Error(`api_status_${response.status}`);
  return response.json();
}

function buildReport(input) {
  return {
    schemaVersion: "wcp-resilience-002.v1",
    accepted: input.accepted,
    retention: {
      expiredCursorStatus: checkPassed("attention_cursor_expired_410") ? 410 : 0,
      retainedBaselineCount: input.retentionBaselineCount,
      replayPreserved: checkPassed("retained_attention_replay")
    },
    outageBuckets: input.outageBuckets,
    authority: {
      acceptedBeforeOutages: checkPassed("target_run_accepted"),
      acceptedAfterOutages: checkPassed("accepted_run_preserved_during_outages"),
      executeIntents: input.executeIntents,
      cancelIntents: 0,
      mutationAttemptsThroughFaultProxy: proxy?.metrics.mutationAttempts ?? 0,
      terminalStatus: input.terminalStatus,
      terminalCount: checkPassed("single_authoritative_terminal") ? 1 : 0,
      sequenceCount: input.eventSummary.count,
      sequenceGapCount: input.eventSummary.gapCount,
      sequenceDuplicateCount: input.eventSummary.duplicateCount,
      duplicateSideEffects: input.duplicateSideEffects
    },
    cleanup,
    checks
  };
}

function renderMarkdown(value) {
  const lines = [
    "# WCP-RESILIENCE-002 部署态安全验收报告",
    "",
    `- 结果：${value.accepted ? "通过" : "失败"}`,
    `- Attention 过期游标：HTTP ${value.retention.expiredCursorStatus}`,
    `- Retained baseline 条目数：${value.retention.retainedBaselineCount}`,
    `- 故障窗口：${value.outageBuckets.map((bucket) => `${bucket.durationSeconds}s`).join(" / ") || "未完成"}`,
    `- Execute / Cancel：${value.authority.executeIntents} / ${value.authority.cancelIntents}`,
    `- 唯一终态：${value.authority.terminalCount}`,
    `- Sequence gap / duplicate：${value.authority.sequenceGapCount} / ${value.authority.sequenceDuplicateCount}`,
    `- 重复副作用：${value.authority.duplicateSideEffects}`,
    `- 清理后 Active Run / Session / Workspace：${value.cleanup.runsActive} / ${value.cleanup.sessionsActive} / ${value.cleanup.workspacesActive}`,
    "",
    "报告不包含实体标识、URL、prompt、credential、tool payload 或 private trace。",
    ""
  ];
  return lines.join("\n");
}

function check(name, passed) {
  checks.push({ name, passed: Boolean(passed) });
  if (!passed) throw new Error(`check_failed_${name}`);
}

function checkPassed(name) {
  return checks.some((item) => item.name === name && item.passed);
}

function duplicateRecordCount(records) {
  const identities = records
    .map((record) => record.id ?? record.toolCallId ?? record.operationId)
    .filter((identity) => typeof identity === "string" && identity.length > 0);
  return identities.length - new Set(identities).size;
}

function emptyCleanup() {
  return { projectArchived: false, runsActive: 0, sessionsActive: 0, workspacesActive: 0 };
}

function parseArgs(argv) {
  const read = (name, fallback) => {
    const index = argv.indexOf(name);
    return index === -1 ? fallback : argv[index + 1];
  };
  const pollIntervalMs = Number(read("--poll-ms", "1000"));
  const recoveryIntervalMs = Number(read("--recovery-ms", "3000"));
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 100 || pollIntervalMs > 10_000) throw new Error("invalid_poll_interval");
  if (!Number.isInteger(recoveryIntervalMs) || recoveryIntervalMs < 0 || recoveryIntervalMs > 30_000) throw new Error("invalid_recovery_interval");
  return {
    baseUrl: read("--base-url", "http://127.0.0.1:18787"),
    composeProject: read("--compose-project", "crewbeelab-waggle-resilience"),
    outputDirectory: read("--output-dir", undefined),
    outageDurations: parseOutageDurations(read("--outages", undefined)),
    pollIntervalMs,
    recoveryIntervalMs
  };
}

async function command(file, args) {
  return execFileAsync(file, args, { cwd: repositoryRoot, windowsHide: true, timeout: 30_000, maxBuffer: 1024 * 1024 });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
