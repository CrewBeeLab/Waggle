import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { buildReviewFixture, buildReviewRelationship } from "./tool-live-review-fixture.mjs";

const execFileAsync = promisify(execFile);
const scriptRoot = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptRoot, "..");
const defaultFixtureDir = path.join(repositoryRoot, "examples", "tool-live-fixture");
const defaultPackagePath = path.join(repositoryRoot, "examples", "tool-live-agent-package", "agent.package.json");
const terminalStatuses = new Set(["succeeded", "failed", "cancelled", "expired"]);
const terminalEventTypes = new Set(["run.succeeded", "run.failed", "run.cancelled", "run.expired"]);
const toolTerminalTypes = new Set(["tool.call.completed", "tool.call.failed", "tool.call.denied"]);
const apiTelemetry = [];

const options = parseArgs(process.argv.slice(2));
const batchId = options.batchId ?? new Date().toISOString().replace(/[:.]/g, "-");
const outputDir = path.resolve(options.outputDir ?? path.join(repositoryRoot, ".waggle", "tool-live", batchId));
const packageManifest = JSON.parse(await readFile(options.packagePath ?? defaultPackagePath, "utf8"));
const fixtureDir = path.resolve(options.fixtureDir ?? defaultFixtureDir);
const cases = [];
const reviewRelationships = [];
const preflight = {};
let resourceMetrics;
let stopResourceMonitor;
let fatalError;

installInterruptionMarkers();

try {
  await mkdir(outputDir, { recursive: true });
  process.stdout.write("[setup] checking Waggle service readiness\n");
  await assertServiceReady();
  process.stdout.write("[setup] checking acceptance AgentPackage\n");
  await ensureAgentPackage(packageManifest);
  process.stdout.write("[setup] running controlled fault matrix\n");
  preflight.faultMatrix = await runControlledFaultMatrix();
  if (!preflight.faultMatrix.passed) throw new Error("controlled_fault_matrix_failed");
  process.stdout.write("[setup] resolving the packaged Control Plane container\n");
  const containerId = await resolveControlPlaneContainer();
  stopResourceMonitor = await startResourceMonitor(containerId);
  for (let index = 1; index <= options.repetitions; index += 1) {
    cases.push(await executeCase({ caseName: `repeat-${String(index).padStart(2, "0")}`, kind: "standard", minimumToolCalls: 20, containerId }));
  }
  if (!options.skipLong) {
    cases.push(await executeCase({ caseName: "long-chain", kind: "long", minimumToolCalls: 30, containerId }));
  }
} catch (error) {
  fatalError = safeError(error);
} finally {
  resourceMetrics = stopResourceMonitor === undefined ? undefined : await stopResourceMonitor();
  const reviewFixture = buildReviewFixture({ batchId, keepProjects: options.keepProjects, relationships: reviewRelationships });
  await writeFile(path.join(outputDir, "desktop-review-fixture.json"), `${JSON.stringify(reviewFixture, null, 2)}\n`, "utf8");
  const report = await buildReport({ cases, fatalError, preflight, resourceMetrics, reviewFixture });
  await writeFile(path.join(outputDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  await writeFile(path.join(outputDir, "report.md"), renderMarkdown(report), "utf8");
  process.stdout.write(`WCP-TOOL-LIVE-001 report: ${path.join(outputDir, "report.json")}\n`);
  if (fatalError !== undefined || cases.some((item) => !item.accepted)) process.exitCode = 1;
}

async function executeCase(input) {
  const startedAt = new Date().toISOString();
  const raw = { projectId: undefined, sessionId: undefined, runId: undefined, workspaceId: undefined };
  const observations = { confirmations: [], executionTransport: undefined, sse: undefined, baseline: undefined, verifier: undefined };
  let accepted = false;
  let checks = [];
  let metrics = emptyMetrics();
  let failure;
  process.stdout.write(`[${input.caseName}] creating isolated project\n`);
  try {
    const projectResult = await api("/waggle/v1/projects", {
      method: "POST",
      expected: [201],
      body: {
        displayName: `WCP Tool Live ${input.caseName}`,
        externalRef: `tool-live:${batchId}:${input.caseName}`,
        external: { provider: "wcp-tool-live", tenantRef: batchId, projectRef: input.caseName },
        templateId: "desktop-default",
        filesystem: { driver: "managed_workspace", accessMode: "staged_write", shellMode: "allow" },
        policy: { maxRunDurationSeconds: Math.ceil(options.maxRunMs / 1000) }
      }
    });
    const project = projectResult.project ?? projectResult;
    raw.projectId = project.projectId ?? project.id;
    const workspace = await waitForWorkspace(raw.projectId);
    raw.workspaceId = workspace.id;
    await seedFixture(input.containerId, workspace.rootPath);
    observations.baseline = await dockerExec(input.containerId, workspace.rootPath, ["node", "--test"]);
    if (observations.baseline.exitCode !== 0) throw new Error(`fixture_baseline_failed:${observations.baseline.stderr}`);

    const taskFile = input.kind === "long" ? "TASK-LONG.md" : "TASK.md";
    const prompt = `Read ${taskFile} and complete that bounded programming task. Follow its tests-before-implementation workflow, stay inside its allowed paths, run focused and full tests, inspect the final diff, and give an evidence-aligned summary.`;
    const created = await api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/runs`, {
      method: "POST",
      expected: [201],
      body: {
        agentPackageId: packageManifest.packageId,
        agentId: packageManifest.defaultAgentId,
        actorRef: `user:wcp-tool-live:${batchId}:${input.caseName}`,
        input: { message: prompt },
        idempotencyKey: `wcp-tool-live-${batchId}-${input.caseName}`,
        modelRequest: { settings: { reasoningEffort: "none", maxOutputTokens: 16384 } }
      }
    });
    raw.runId = created.runId ?? created.id;
    raw.sessionId = created.sessionId;
    process.stdout.write(`[${input.caseName}] run ${redactId(raw.runId)} created; starting one execute intent\n`);

    const firstSsePromise = collectSse(raw.runId, { stopAfterEvents: 8, timeoutMs: 120_000 });
    await sleep(100);
    const executePromise = api(`/waggle/v1/runs/${encodeURIComponent(raw.runId)}/execute`, {
      method: "POST",
      expected: [200],
      body: { workerId: `worker_wcp_tool_live_${input.caseName}`, poolId: "pool_wcp_tool_live" },
      timeoutMs: options.maxRunMs + 60_000
    }).then((value) => ({ status: "completed", value })).catch((error) => ({ status: "transport_error", error: safeError(error) }));
    const confirmationPromise = resolveConfirmations(raw.runId, observations.confirmations, options.maxRunMs + 60_000)
      .then(() => ({ status: "completed" }))
      .catch((error) => ({ status: "error", error: safeError(error) }));
    const firstSse = await firstSsePromise;
    const resumedSsePromise = collectSse(raw.runId, { afterSequence: firstSse.lastSequence, timeoutMs: options.maxRunMs + 60_000 });
    const run = await waitForTerminalRun(raw.runId, options.maxRunMs + 60_000);
    const confirmationOutcome = await confirmationPromise;
    if (confirmationOutcome.status === "error") throw new Error(`confirmation_monitor_failed:${confirmationOutcome.error.message}`);
    const resumedSse = await resumedSsePromise;
    observations.executionTransport = await settle(executePromise, 30_000, { status: "still_pending_after_terminal" });
    observations.sse = summarizeSse(firstSse, resumedSse);
    raw.sessionId = raw.sessionId ?? run.sessionId;

    const surfaces = await collectSurfaces(raw);
    const reconciliation = reconcileCase({ raw, run, surfaces, sseEvents: [...firstSse.events, ...resumedSse.events], minimumToolCalls: input.minimumToolCalls, kind: input.kind });
    checks = reconciliation.checks;
    metrics = reconciliation.metrics;
    observations.verifier = await dockerExec(input.containerId, workspace.rootPath, ["node", input.kind === "long" ? "verification/long.mjs" : "verification/standard.mjs"]);
    checks.push(check("independent_verifier", observations.verifier.exitCode === 0, observations.verifier.exitCode === 0 ? observations.verifier.stdout.trim() : observations.verifier.stderr.trim()));
    checks.push(check("final_full_test", await finalFullTestPasses(input.containerId, workspace.rootPath), "docker-side node --test after the governed Run"));
    accepted = checks.every((item) => item.passed);
    if (!accepted) failure = { code: "acceptance_checks_failed", failedChecks: checks.filter((item) => !item.passed).map((item) => item.name) };
  } catch (error) {
    failure = safeError(error);
    if (raw.runId !== undefined) {
      const bestEffort = await collectFailureEvidence(raw).catch((evidenceError) => ({ collectionError: safeError(evidenceError) }));
      await writeFile(path.join(outputDir, `${input.caseName}-failure.json`), `${JSON.stringify(sanitizeEvidence(bestEffort), null, 2)}\n`, "utf8");
    }
  } finally {
    const cleanup = options.keepProjects ? { skipped: true, reason: "retained_for_desktop_review" } : await cleanupCase(raw);
    const reviewRelationship = buildReviewRelationship({
      caseName: input.caseName,
      raw,
      packageManifest,
      keepProjects: options.keepProjects,
      cleanup
    });
    if (reviewRelationship !== undefined) reviewRelationships.push(reviewRelationship);
    const relationshipCaptured = reviewRelationship !== undefined;
    checks.push(check("desktop_review_relationship", relationshipCaptured, relationshipCaptured ? "Project -> Session -> Run -> AgentPackage version captured" : "complete review coordinates were not available"));
    const cleanupPassed = options.keepProjects || (
      cleanup.projectArchived === true
      && cleanup.activeRuns === 0
      && cleanup.activeSessions === 0
      && cleanup.activeWorkspaces === 0
      && cleanup.errors.length === 0
    );
    checks.push(check(
      "resource_cleanup",
      cleanupPassed,
      options.keepProjects
        ? "deferred explicitly for Desktop review"
        : `projectArchived=${cleanup.projectArchived}; active=${cleanup.activeRuns}/${cleanup.activeSessions}/${cleanup.activeWorkspaces}; errors=${cleanup.errors.length}`
    ));
    accepted = accepted && relationshipCaptured && cleanupPassed;
    const result = {
      caseName: input.caseName,
      kind: input.kind,
      accepted,
      startedAt,
      completedAt: new Date().toISOString(),
      index: redactResourceIndex(raw),
      minimumToolCalls: input.minimumToolCalls,
      metrics,
      checks,
      observations: sanitizeObservations(observations),
      cleanup,
      ...(failure === undefined ? {} : { failure })
    };
    await writeFile(path.join(outputDir, `${input.caseName}.json`), `${JSON.stringify(result, null, 2)}\n`, "utf8");
    process.stdout.write(`[${input.caseName}] ${accepted ? "accepted" : "failed"}; tools=${metrics.toolCalls}; durationMs=${metrics.durationMs}\n`);
    return result;
  }
}

async function collectSurfaces(raw) {
  const runId = encodeURIComponent(raw.runId);
  const sessionId = encodeURIComponent(raw.sessionId);
  const projectId = encodeURIComponent(raw.projectId);
  const [events, trace, audit, toolCalls, evidence, decisions, run, session, sessionRuns, sessionMessages, sessionSummary, projectSessions, workspaceOperations] = await Promise.all([
    api(`/waggle/v1/runs/${runId}/events?includeDeveloperEvents=true&limit=10000`),
    api(`/waggle/v1/runs/${runId}/trace`),
    api(`/waggle/v1/runs/${runId}/audit`),
    api(`/waggle/v1/runs/${runId}/tool-calls`),
    api(`/waggle/v1/runs/${runId}/evidence`),
    api(`/waggle/v1/runs/${runId}/permission-decisions`),
    api(`/waggle/v1/runs/${runId}`),
    api(`/waggle/v1/sessions/${sessionId}`),
    api(`/waggle/v1/sessions/${sessionId}/runs`),
    api(`/waggle/v1/sessions/${sessionId}/messages`),
    api(`/waggle/v1/sessions/${sessionId}/summary`),
    api(`/waggle/v1/projects/${projectId}/sessions`),
    api(`/waggle/v1/dev/runs/${runId}/workspace-operations`)
  ]);
  return { events: events.events ?? [], trace: trace.events ?? [], audit: audit.records ?? [], toolCalls: toolCalls.toolCalls ?? [], evidence, decisions: decisions.decisions ?? [], run, session, sessionRuns, sessionMessages, sessionSummary, projectSessions, workspaceOperations };
}

function reconcileCase(input) {
  const checks = [];
  const events = input.surfaces.events;
  const trace = input.surfaces.trace;
  const toolCalls = input.surfaces.toolCalls;
  const eventSequences = events.map((event) => event.sequence);
  const traceSequences = trace.map((event) => event.sequence);
  const terminalEvents = trace.filter((event) => terminalEventTypes.has(event.type));
  const toolStatusCounts = countBy(toolCalls, (item) => item.status);
  const toolNames = [...new Set(toolCalls.map((item) => item.toolName))].sort();
  const lifecycleErrors = [];
  for (const toolCall of toolCalls) {
    const relevant = trace.filter((event) => toolCallIdOf(event) === (toolCall.id ?? toolCall.toolCallId));
    const started = relevant.filter((event) => event.type === "tool.call.started");
    const terminal = relevant.filter((event) => toolTerminalTypes.has(event.type));
    if (started.length !== 1 || terminal.length !== 1) lifecycleErrors.push({ toolCallId: redactId(toolCall.id ?? toolCall.toolCallId), started: started.length, terminal: terminal.length });
  }
  const evidenceToolCalls = input.surfaces.evidence.toolCalls ?? [];
  const directToolState = toolCalls.map((item) => `${item.id ?? item.toolCallId}:${item.status}`).sort();
  const evidenceToolState = evidenceToolCalls.map((item) => `${item.id ?? item.toolCallId}:${item.status}`).sort();
  const sessionRuns = input.surfaces.sessionRuns.runs ?? input.surfaces.sessionRuns.items ?? [];
  const sessionRun = sessionRuns.find((item) => (item.runId ?? item.id) === input.raw.runId);
  const changedPaths = collectChangedPaths(input.surfaces.evidence);
  const allowedPath = input.kind === "long" ? /^(?:src|test|bin|docs)\//u : /^(?:src|test|docs)\//u;
  const sseSequences = input.sseEvents.map((event) => event.sequence);
  const effectiveness = effectiveToolCalls(toolCalls);

  checks.push(check("run_succeeded", input.run.status === "succeeded", input.run.status));
  checks.push(check("minimum_meaningful_tool_calls", effectiveness.effectiveCalls >= input.minimumToolCalls, `${effectiveness.effectiveCalls}/${input.minimumToolCalls}`));
  checks.push(check("repeated_failure_loop_bounded", effectiveness.maximumRepeatedFailure <= 3, effectiveness.maximumRepeatedFailure));
  checks.push(check("no_progress_ratio_bounded", effectiveness.noProgressRatio <= 0.35, effectiveness.noProgressRatio));
  checks.push(check("tool_variety", toolNames.length >= 5 && toolNames.includes("workspace.patch") && toolNames.includes("shell.exec"), toolNames.join(", ")));
  checks.push(check("one_started_one_terminal_per_tool", lifecycleErrors.length === 0, lifecycleErrors));
  checks.push(check("event_sequence_monotonic", strictlyIncreasing(eventSequences), sequenceProblem(eventSequences)));
  checks.push(check("trace_sequence_monotonic", strictlyIncreasing(traceSequences), sequenceProblem(traceSequences)));
  checks.push(check("event_ids_unique", unique(events.map((event) => event.id)), `${events.length} events`));
  checks.push(check("trace_ids_unique", unique(trace.map((event) => event.id)), `${trace.length} trace events`));
  checks.push(check("single_run_terminal", terminalEvents.length === 1 && terminalEvents[0]?.type === "run.succeeded", terminalEvents.map((event) => event.type)));
  checks.push(check("run_evidence_status_agree", input.surfaces.evidence.run?.status === input.run.status, `${input.run.status}/${input.surfaces.evidence.run?.status}`));
  checks.push(check("session_history_status_agree", sessionRun?.status === input.run.status, `${input.run.status}/${sessionRun?.status}`));
  checks.push(check("tool_public_evidence_agree", JSON.stringify(directToolState) === JSON.stringify(evidenceToolState), { directToolState, evidenceToolState }));
  checks.push(check("tool_audit_coverage", terminalAuditCoverage(toolCalls, input.surfaces.audit), `${input.surfaces.audit.length} audit records`));
  checks.push(check("allowed_diff_paths", changedPaths.length > 0 && changedPaths.every((item) => allowedPath.test(item)), changedPaths));
  checks.push(check("sse_disconnect_resume", unique(sseSequences) && sameNumbers(sseSequences, eventSequences), { sse: sseSequences.length, rest: eventSequences.length }));
  checks.push(check("message_completed", events.some((event) => event.type === "message.completed"), "final durable assistant message"));
  checks.push(check("final_summary_evidence_aligned", summaryMatchesEvidence(input.run, toolCalls, events), "summary references tests and does not contradict terminal evidence"));

  const createdAt = Date.parse(input.run.createdAt ?? terminalEvents[0]?.timestamp ?? new Date().toISOString());
  const completedAt = Date.parse(terminalEvents[0]?.timestamp ?? input.run.updatedAt ?? new Date().toISOString());
  return {
    checks,
    metrics: {
      toolCalls: toolCalls.length,
      effectiveToolCalls: effectiveness.effectiveCalls,
      maximumRepeatedFailure: effectiveness.maximumRepeatedFailure,
      noProgressRatio: effectiveness.noProgressRatio,
      failureFingerprints: effectiveness.failureFingerprints,
      distinctTools: toolNames.length,
      toolNames,
      succeededTools: toolStatusCounts.executed ?? 0,
      failedTools: toolStatusCounts.failed ?? 0,
      deniedTools: toolStatusCounts.denied ?? 0,
      confirmationCount: (input.surfaces.evidence.confirmations ?? []).length,
      maximumConsecutiveToolCalls: maximumConsecutiveToolCalls(trace),
      durationMs: Math.max(0, completedAt - createdAt),
      eventCount: events.length,
      traceCount: trace.length,
      eventGapCount: symmetricDifferenceCount(sseSequences, eventSequences),
      traceGapCount: sequenceGaps(traceSequences),
      duplicateSideEffects: duplicateSideEffectCount(input.surfaces.evidence.workspaceOperations ?? []),
      failedToolRecoveryRate: failedToolRecoveryRate(toolCalls, trace)
    }
  };
}

async function collectSse(runId, input) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("sse_timeout")), input.timeoutMs);
  const events = [];
  let disconnected = false;
  let lastSequence = input.afterSequence ?? 0;
  try {
    const response = await fetch(`${options.baseUrl}/waggle/v1/runs/${encodeURIComponent(runId)}/events:stream?includeDeveloperEvents=true`, {
      headers: lastSequence > 0 ? { "Last-Event-ID": String(lastSequence) } : {},
      signal: controller.signal
    });
    if (!response.ok || response.body === null) throw new Error(`sse_http_${response.status}`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, boundary).replace(/\r/g, "");
        buffer = buffer.slice(boundary + 2);
        const parsed = parseSseBlock(block);
        if (parsed?.data?.sequence !== undefined) {
          events.push(parsed.data);
          lastSequence = Math.max(lastSequence, parsed.data.sequence);
          if (input.stopAfterEvents !== undefined && events.length >= input.stopAfterEvents) {
            disconnected = true;
            await reader.cancel("intentional_acceptance_disconnect");
            return { events, lastSequence, disconnected, terminal: false };
          }
          if (terminalEventTypes.has(parsed.data.type)) return { events, lastSequence, disconnected, terminal: true };
        }
      }
      if (done) break;
    }
    return { events, lastSequence, disconnected, terminal: events.some((event) => terminalEventTypes.has(event.type)) };
  } finally {
    clearTimeout(timer);
  }
}

function parseSseBlock(block) {
  let eventName = "message";
  const dataLines = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) eventName = line.slice(6).trim();
    if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
  }
  if (eventName === "run.heartbeat" || dataLines.length === 0) return undefined;
  return { eventName, data: JSON.parse(dataLines.join("\n")) };
}

async function resolveConfirmations(runId, records, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  const decided = new Set();
  while (Date.now() < deadline) {
    const [run, response] = await Promise.all([
      api(`/waggle/v1/runs/${encodeURIComponent(runId)}`),
      api(`/waggle/v1/runs/${encodeURIComponent(runId)}/confirmations`)
    ]);
    for (const confirmation of response.confirmations ?? []) {
      if (confirmation.status !== "pending" || decided.has(confirmation.id)) continue;
      const decision = await api(`/waggle/v1/runs/${encodeURIComponent(runId)}/confirmations/${encodeURIComponent(confirmation.id)}/decide`, {
        method: "POST",
        expected: [201],
        body: { decision: "approve", decidedBy: "wcp-tool-live-harness" }
      });
      decided.add(confirmation.id);
      records.push({ id: redactId(confirmation.id), kind: confirmation.kind, toolName: confirmation.toolName, decision: decision.decision?.decision ?? "confirmed" });
    }
    if (terminalStatuses.has(run.status)) return;
    await sleep(250);
  }
  throw new Error("confirmation_loop_timeout");
}

async function waitForTerminalRun(runId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const run = await api(`/waggle/v1/runs/${encodeURIComponent(runId)}`);
    if (terminalStatuses.has(run.status)) return run;
    await sleep(500);
  }
  throw new Error(`run_terminal_timeout:${redactId(runId)}`);
}

async function ensureAgentPackage(manifest) {
  const response = await fetch(`${options.baseUrl}/waggle/v1/packages/${encodeURIComponent(manifest.packageId)}`, { signal: AbortSignal.timeout(30_000) });
  if (response.status === 404) {
    await api("/waggle/v1/packages", { method: "POST", expected: [201], body: manifest });
    return;
  }
  if (!response.ok) throw new Error(`package_lookup_failed:${response.status}`);
  const existing = await response.json();
  if (existing.version !== manifest.version) {
    await api("/waggle/v1/packages", { method: "POST", expected: [201], body: manifest });
    return;
  }
  if (manifestHash(existing) !== manifestHash(manifest)) throw new Error(`package_content_mismatch_same_version:${manifest.version}`);
}

async function assertServiceReady() {
  const [health, doctor, compatibility] = await Promise.all([
    api("/waggle/v1/health"),
    api("/waggle/v1/doctor"),
    api("/waggle/v1/compatibility")
  ]);
  if (health.status !== "ok" || doctor.status !== "ok" || compatibility.status !== "compatible") throw new Error("waggle_service_not_ready");
}

async function resolveControlPlaneContainer() {
  const result = await command("docker", ["ps", "--filter", "label=com.docker.compose.project=crewbeelab-waggle", "--filter", "label=com.docker.compose.service=control-plane", "--format", "{{.ID}}"]);
  const ids = result.stdout.trim().split(/\s+/).filter(Boolean);
  if (ids.length !== 1) throw new Error(`control_plane_container_count:${ids.length}`);
  return ids[0];
}

async function waitForWorkspace(projectId) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const result = await api(`/waggle/v1/dev/projects/${encodeURIComponent(projectId)}/workspace`);
    const workspace = (result.workspaces ?? []).find((item) => item.status === "active");
    if (workspace?.rootPath !== undefined) return workspace;
    await sleep(100);
  }
  throw new Error("project_workspace_not_ready");
}

async function seedFixture(containerId, rootPath) {
  const source = `${fixtureDir}${path.sep}.`;
  await command("docker", ["cp", source, `${containerId}:${rootPath}`]);
}

async function dockerExec(containerId, cwd, argv) {
  const result = await command("docker", ["exec", "-w", cwd, containerId, ...argv], { reject: false, maxBuffer: 4 * 1024 * 1024 });
  return { exitCode: result.exitCode, stdout: bounded(result.stdout), stderr: bounded(result.stderr) };
}

async function finalFullTestPasses(containerId, cwd) {
  const result = await dockerExec(containerId, cwd, ["node", "--test"]);
  return result.exitCode === 0;
}

async function cleanupCase(raw) {
  const result = { sessionsArchived: 0, projectArchived: false, activeRuns: 0, activeSessions: 0, activeWorkspaces: 0, errors: [] };
  if (raw.projectId === undefined) return result;
  try {
    const sessions = await api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/sessions`);
    for (const session of sessions.sessions ?? []) {
      const sessionId = session.sessionId ?? session.id;
      if (session.status !== "archived") {
        await api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/sessions/${encodeURIComponent(sessionId)}/archive`, { method: "POST", body: {} });
        result.sessionsArchived += 1;
      }
    }
    await api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/archive`, { method: "POST", body: {} });
    result.projectArchived = true;
    const [postSessions, postWorkspace] = await Promise.all([
      api(`/waggle/v1/projects/${encodeURIComponent(raw.projectId)}/sessions`),
      api(`/waggle/v1/dev/projects/${encodeURIComponent(raw.projectId)}/workspace`)
    ]);
    result.activeSessions = (postSessions.sessions ?? []).filter((item) => item.status !== "archived").length;
    result.activeWorkspaces = (postWorkspace.workspaces ?? []).filter((item) => item.status === "active").length;
    if (raw.sessionId !== undefined) {
      const runs = await api(`/waggle/v1/sessions/${encodeURIComponent(raw.sessionId)}/runs`);
      result.activeRuns = (runs.runs ?? runs.items ?? []).filter((item) => !terminalStatuses.has(item.status)).length;
    }
  } catch (error) {
    result.errors.push(safeError(error));
  }
  return result;
}

async function collectFailureEvidence(raw) {
  const runId = encodeURIComponent(raw.runId);
  const [run, events, toolCalls, evidence] = await Promise.all([
    api(`/waggle/v1/runs/${runId}`),
    api(`/waggle/v1/runs/${runId}/events?includeDeveloperEvents=true&limit=10000`),
    api(`/waggle/v1/runs/${runId}/tool-calls`),
    api(`/waggle/v1/runs/${runId}/evidence`)
  ]);
  return { run, events: events.events, toolCalls: toolCalls.toolCalls, evidence };
}

async function buildReport(input) {
  const [health, doctor, compatibility] = await Promise.all([
    api("/waggle/v1/health").catch(() => undefined),
    api("/waggle/v1/doctor").catch(() => undefined),
    api("/waggle/v1/compatibility").catch(() => undefined)
  ]);
  const durations = input.cases.map((item) => item.metrics.durationMs).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const totalFailedTools = sum(input.cases, (item) => item.metrics.failedTools);
  const recoveredFailedTools = sum(input.cases, (item) => Math.round(item.metrics.failedTools * item.metrics.failedToolRecoveryRate));
  const telemetry = summarizeApiTelemetry(apiTelemetry);
  const resourceGate = evaluateResourceGate(input.resourceMetrics, telemetry);
  const reviewRelationships = input.reviewFixture.relationships.map((item) => ({
    caseName: item.caseName,
    projectRef: redactId(item.projectId),
    sessionRef: redactId(item.sessionId),
    runRef: redactId(item.runId),
    agentPackage: item.agentPackage,
    retention: item.retention
  }));
  return {
    kind: "WCP-TOOL-LIVE-001",
    batchId,
    generatedAt: new Date().toISOString(),
    accepted: input.fatalError === undefined && input.preflight.faultMatrix?.passed === true && resourceGate.passed && input.cases.length === options.repetitions + (options.skipLong ? 0 : 1) && input.cases.every((item) => item.accepted),
    configuration: { baseUrl: options.baseUrl, repetitions: options.repetitions, longChain: !options.skipLong, maxRunMs: options.maxRunMs, keepProjects: options.keepProjects, packageId: packageManifest.packageId, packageVersion: packageManifest.version },
    deployment: { health: health?.status, doctor: doctor?.status, compatibility: compatibility?.status, storage: health?.storage?.driver ?? health?.storage?.status },
    preflight: input.preflight,
    resources: { ...input.resourceMetrics, api: telemetry, gate: resourceGate },
    desktopReview: {
      artifact: "desktop-review-fixture.json",
      retention: input.reviewFixture.retention,
      relationshipCount: reviewRelationships.length,
      cleanup: input.reviewFixture.cleanup,
      relationships: reviewRelationships
    },
    aggregate: {
      cases: input.cases.length,
      successes: input.cases.filter((item) => item.accepted).length,
      successRate: ratio(input.cases.filter((item) => item.accepted).length, input.cases.length),
      p50DurationMs: percentile(durations, 0.5),
      p95DurationMs: percentile(durations, 0.95),
      totalToolCalls: sum(input.cases, (item) => item.metrics.toolCalls),
      toolFailureRecoveryRate: ratio(recoveredFailedTools, totalFailedTools),
      duplicateSideEffects: sum(input.cases, (item) => item.metrics.duplicateSideEffects),
      eventGaps: sum(input.cases, (item) => item.metrics.eventGapCount),
      traceGaps: sum(input.cases, (item) => item.metrics.traceGapCount),
      leftoverActiveRuns: options.keepProjects ? null : sum(input.cases, (item) => item.cleanup.activeRuns ?? 0),
      leftoverActiveSessions: options.keepProjects ? null : sum(input.cases, (item) => item.cleanup.activeSessions ?? 0),
      leftoverActiveWorkspaces: options.keepProjects ? null : sum(input.cases, (item) => item.cleanup.activeWorkspaces ?? 0)
    },
    cases: input.cases,
    ...(input.fatalError === undefined ? {} : { fatalError: input.fatalError })
  };
}

function renderMarkdown(report) {
  const rows = report.cases.map((item) => `| ${item.caseName} | ${item.accepted ? "PASS" : "FAIL"} | ${item.metrics.toolCalls} | ${item.metrics.distinctTools} | ${item.metrics.confirmationCount} | ${item.metrics.durationMs} | ${item.metrics.eventGapCount}/${item.metrics.traceGapCount} |`).join("\n");
  const leftovers = report.configuration.keepProjects
    ? "retained for Desktop review"
    : `${report.aggregate.leftoverActiveRuns}/${report.aggregate.leftoverActiveSessions}/${report.aggregate.leftoverActiveWorkspaces}`;
  const relationships = report.desktopReview.relationships.map((item) => `| ${item.caseName} | ${item.projectRef} | ${item.sessionRef} | ${item.runRef} | ${item.agentPackage.id}@${item.agentPackage.version} |`).join("\n");
  return `# WCP-TOOL-LIVE-001\n\n- Batch: \`${report.batchId}\`\n- Accepted: **${report.accepted ? "yes" : "no"}**\n- Success rate: ${report.aggregate.successRate}\n- Duration P50/P95: ${report.aggregate.p50DurationMs} / ${report.aggregate.p95DurationMs} ms\n- Tool calls: ${report.aggregate.totalToolCalls}\n- Duplicate side effects: ${report.aggregate.duplicateSideEffects}\n- Leftover active Run/Session/Workspace: ${leftovers}\n- Desktop review fixture: \`${report.desktopReview.artifact}\` (${report.desktopReview.retention})\n- Cleanup order: ${report.desktopReview.cleanup.order.join(" -> ")}\n\n| Case | Result | Tool calls | Tool kinds | Confirmations | Duration ms | Event/trace gaps |\n| --- | --- | ---: | ---: | ---: | ---: | ---: |\n${rows}\n\n## Desktop review relationship index\n\n| Case | Project ref | Session ref | Run ref | AgentPackage |\n| --- | --- | --- | --- | --- |\n${relationships}\n`;
}

async function api(route, input = {}) {
  const startedAt = performance.now();
  const response = await fetch(`${options.baseUrl}${route}`, {
    method: input.method ?? "GET",
    headers: input.body === undefined ? {} : { "content-type": "application/json" },
    ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    signal: AbortSignal.timeout(input.timeoutMs ?? 30_000)
  });
  const text = await response.text();
  apiTelemetry.push({ kind: route.includes("/events") ? "events" : route.endsWith("/trace") ? "trace" : "other", durationMs: performance.now() - startedAt, bytes: Buffer.byteLength(text, "utf8") });
  let body;
  try { body = text.length === 0 ? {} : JSON.parse(text); } catch { body = { text: bounded(text) }; }
  const expected = input.expected ?? [200];
  if (!expected.includes(response.status)) throw new Error(`http_${response.status}:${route}:${bounded(JSON.stringify(body), 1000)}`);
  return body;
}

async function command(executable, args, input = {}) {
  try {
    const result = await execFileAsync(executable, args, { encoding: "utf8", maxBuffer: input.maxBuffer ?? 1024 * 1024, windowsHide: true, ...(input.cwd === undefined ? {} : { cwd: input.cwd }) });
    return { exitCode: 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  } catch (error) {
    const result = { exitCode: Number.isInteger(error.code) ? error.code : 1, stdout: error.stdout ?? "", stderr: error.stderr ?? error.message ?? "command failed" };
    if (input.reject === false) return result;
    throw new Error(`${executable}_failed:${bounded(result.stderr)}`);
  }
}

function parseArgs(args) {
  const result = { baseUrl: "http://127.0.0.1:8787", repetitions: 5, maxRunMs: 45 * 60 * 1000, skipLong: false, keepProjects: false };
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (value === "--base-url") result.baseUrl = requiredArg(args, ++index, value).replace(/\/$/u, "");
    else if (value === "--repetitions") result.repetitions = positiveInteger(requiredArg(args, ++index, value), value);
    else if (value === "--max-run-ms") result.maxRunMs = positiveInteger(requiredArg(args, ++index, value), value);
    else if (value === "--output") result.outputDir = requiredArg(args, ++index, value);
    else if (value === "--batch-id") result.batchId = requiredArg(args, ++index, value);
    else if (value === "--fixture") result.fixtureDir = requiredArg(args, ++index, value);
    else if (value === "--package") result.packagePath = requiredArg(args, ++index, value);
    else if (value === "--skip-long") result.skipLong = true;
    else if (value === "--keep-projects") result.keepProjects = true;
    else throw new Error(`unknown_argument:${value}`);
  }
  return result;
}

function requiredArg(args, index, flag) {
  const value = args[index];
  if (value === undefined || value.startsWith("--")) throw new Error(`missing_argument:${flag}`);
  return value;
}

function positiveInteger(value, flag) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`invalid_argument:${flag}`);
  return parsed;
}

function collectChangedPaths(evidence) {
  const paths = new Set();
  for (const snapshot of evidence.diffSnapshots ?? []) for (const file of snapshot.files ?? snapshot.changedFiles ?? []) if (typeof file.path === "string") paths.add(file.path);
  for (const operation of evidence.workspaceOperations ?? []) if ((operation.operation === "patch" || operation.operation === "write") && typeof operation.path === "string") paths.add(operation.path);
  return [...paths].sort();
}

function summaryMatchesEvidence(run, toolCalls, events) {
  const text = String(run.resultSummary?.finalText ?? "").toLowerCase();
  if (text.length === 0) return false;
  const shellSuccess = toolCalls.some((item) => item.toolName === "shell.exec" && item.status === "executed");
  const patchSuccess = toolCalls.some((item) => item.toolName === "workspace.patch" && item.status === "executed");
  return shellSuccess && patchSuccess && /test|pass|suite/u.test(text) && events.some((event) => event.type === "message.completed");
}

function terminalAuditCoverage(toolCalls, audit) {
  return toolCalls.every((toolCall) => audit.some((record) => (record.subject?.toolCallId ?? record.toolCallId) === (toolCall.id ?? toolCall.toolCallId)));
}

function maximumConsecutiveToolCalls(trace) {
  let current = 0;
  let maximum = 0;
  for (const event of trace) {
    if (toolTerminalTypes.has(event.type)) {
      current += 1;
      maximum = Math.max(maximum, current);
    } else if (event.type === "message.completed" || terminalEventTypes.has(event.type)) {
      current = 0;
    }
  }
  return maximum;
}

function failedToolRecoveryRate(toolCalls, trace) {
  const failed = toolCalls.filter((item) => item.status === "failed");
  if (failed.length === 0) return 1;
  const succeededSequences = trace.filter((event) => event.type === "tool.call.completed").map((event) => event.sequence);
  const recovered = failed.filter((item) => {
    const failure = trace.find((event) => event.type === "tool.call.failed" && toolCallIdOf(event) === (item.id ?? item.toolCallId));
    return failure !== undefined && succeededSequences.some((sequence) => sequence > failure.sequence);
  }).length;
  return ratio(recovered, failed.length);
}

function duplicateSideEffectCount(operations) {
  const sideEffects = operations.filter((item) => ["patch", "write", "artifact"].includes(item.operation));
  const keys = sideEffects.map((item) => item.id ?? `${item.toolCallId}:${item.operation}:${item.path ?? ""}:${item.afterHash ?? ""}`);
  return keys.length - new Set(keys).size;
}

function effectiveToolCalls(toolCalls) {
  const failureCounts = new Map();
  let effectiveCalls = 0;
  let maximumRepeatedFailure = 0;
  const failureFingerprints = [];
  for (const toolCall of toolCalls) {
    const failure = toolCall.publicView?.failure ?? toolCall.failure;
    const code = typeof failure?.code === "string" ? failure.code : undefined;
    const inputFingerprint = typeof failure?.inputFingerprint === "string" ? failure.inputFingerprint : undefined;
    if (toolCall.status === "executed" || code === undefined || inputFingerprint === undefined) {
      effectiveCalls += 1;
      continue;
    }
    const key = `${toolCall.toolName ?? "tool"}:${inputFingerprint}:${code}`;
    const count = (failureCounts.get(key) ?? 0) + 1;
    failureCounts.set(key, count);
    maximumRepeatedFailure = Math.max(maximumRepeatedFailure, count);
    if (count === 1) {
      effectiveCalls += 1;
      failureFingerprints.push({ inputFingerprint, code, count: 1 });
    } else {
      const summary = failureFingerprints.find((item) => item.inputFingerprint === inputFingerprint && item.code === code);
      if (summary !== undefined) summary.count = count;
    }
  }
  return {
    effectiveCalls,
    maximumRepeatedFailure,
    noProgressRatio: ratio(toolCalls.length - effectiveCalls, toolCalls.length),
    failureFingerprints: failureFingerprints.slice(0, 20)
  };
}

async function runControlledFaultMatrix() {
  const pattern = [
    "retries retry-safe provider failures",
    "persists and resumes shell confirmation exactly once",
    "denies protected or schema-invalid tool calls fail closed",
    "Direct Mode shell projections retain bounded command and output previews",
    "watchdog terminalizes stalled, reset, denied, and lost-worker runs",
    "enforces tool-call idempotency",
    "stops repeated identical failures"
  ].join("|");
  const result = await command(process.execPath, ["--test", "--test-name-pattern", pattern, "test/runtimeToolExecutor.test.mjs", "test/sessionRunLifecycle.test.mjs"], { reject: false, cwd: repositoryRoot, maxBuffer: 4 * 1024 * 1024 });
  return {
    passed: result.exitCode === 0,
    processRecovery: "lost worker converges to one expired terminal without replay",
    taskRecovery: "retry-safe reads and same-Run confirmation resume are independently verified",
    matrix: ["retry_safe_read", "confirmation_same_run", "policy_denial", "large_output_bounded", "lost_worker", "idempotent_side_effect", "loop_guard"],
    exitCode: result.exitCode,
    output: bounded(result.exitCode === 0 ? result.stdout : result.stderr, 4000)
  };
}

async function startResourceMonitor(controlPlaneContainerId) {
  const postgres = await command("docker", ["ps", "--filter", "label=com.docker.compose.project=crewbeelab-waggle", "--filter", "label=com.docker.compose.service=postgres", "--format", "{{.ID}}"]);
  const postgresContainerId = postgres.stdout.trim().split(/\s+/u).filter(Boolean)[0];
  const samples = [];
  let stopped = false;
  let activeSample = Promise.resolve();
  const sample = async () => {
    if (stopped || postgresContainerId === undefined) return;
    const result = await command("docker", ["stats", "--no-stream", "--format", "{{json .}}", controlPlaneContainerId, postgresContainerId], { reject: false });
    for (const line of result.stdout.split(/\r?\n/u).filter(Boolean)) {
      try {
        const value = JSON.parse(line);
        samples.push({ name: value.ID === controlPlaneContainerId.slice(0, 12) ? "control_plane" : "postgres", cpuPercent: parsePercent(value.CPUPerc), memoryBytes: parseDockerBytes(String(value.MemUsage ?? "").split("/")[0]) });
      } catch {
        // A malformed docker stats line is omitted and surfaced by the resource gate.
      }
    }
  };
  await sample();
  const interval = setInterval(() => {
    activeSample = activeSample.then(sample);
  }, 2_000);
  interval.unref?.();
  return async () => {
    stopped = true;
    clearInterval(interval);
    await activeSample;
    return summarizeResourceSamples(samples);
  };
}

function summarizeResourceSamples(samples) {
  const summarize = (name) => {
    const values = samples.filter((sample) => sample.name === name);
    return {
      samples: values.length,
      peakMemoryBytes: Math.max(0, ...values.map((sample) => sample.memoryBytes)),
      peakCpuPercent: Math.max(0, ...values.map((sample) => sample.cpuPercent))
    };
  };
  return {
    controlPlane: { ...summarize("control_plane"), heapBytes: { available: false, reason: "no_public_runtime_heap_metric" } },
    postgres: summarize("postgres")
  };
}

function summarizeApiTelemetry(samples) {
  const summarize = (kind) => {
    const values = samples.filter((sample) => sample.kind === kind);
    const durations = values.map((sample) => sample.durationMs).sort((left, right) => left - right);
    return { count: values.length, bytes: sum(values, (value) => value.bytes), p50Ms: percentile(durations, 0.5), p95Ms: percentile(durations, 0.95) };
  };
  return { events: summarize("events"), trace: summarize("trace"), other: summarize("other") };
}

function evaluateResourceGate(resources, telemetry) {
  const checks = [
    { name: "control_plane_peak_memory", passed: (resources?.controlPlane?.peakMemoryBytes ?? Number.POSITIVE_INFINITY) <= 4 * 1024 ** 3 },
    { name: "postgres_peak_memory", passed: (resources?.postgres?.peakMemoryBytes ?? Number.POSITIVE_INFINITY) <= 2 * 1024 ** 3 },
    { name: "events_p95_latency", passed: telemetry.events.count > 0 && telemetry.events.p95Ms <= 2_000 },
    { name: "trace_p95_latency", passed: telemetry.trace.count > 0 && telemetry.trace.p95Ms <= 5_000 }
  ];
  return { passed: checks.every((item) => item.passed), checks };
}

function parsePercent(value) {
  const parsed = Number.parseFloat(String(value ?? "").replace("%", ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseDockerBytes(value) {
  const match = value.trim().match(/^([0-9.]+)\s*([kmgt]?i?b)$/iu);
  if (match === null) return 0;
  const units = { b: 1, kb: 1_000, mb: 1_000 ** 2, gb: 1_000 ** 3, tb: 1_000 ** 4, kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3, tib: 1024 ** 4 };
  return Math.round(Number.parseFloat(match[1]) * (units[match[2].toLowerCase()] ?? 1));
}

function installInterruptionMarkers() {
  const persist = async (kind, detail) => {
    await mkdir(outputDir, { recursive: true });
    await writeFile(path.join(outputDir, "interrupted.json"), `${JSON.stringify({ kind, detail, batchId, interruptedAt: new Date().toISOString(), completedCases: cases.length }, null, 2)}\n`, "utf8");
  };
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      void persist("signal", signal).finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
    });
  }
  process.once("uncaughtException", (error) => {
    void persist("uncaught_exception", safeError(error)).finally(() => process.exit(1));
  });
  process.once("unhandledRejection", (error) => {
    void persist("unhandled_rejection", safeError(error)).finally(() => process.exit(1));
  });
}

function toolCallIdOf(event) {
  return event.correlation?.toolCallId ?? event.payload?.toolCallId;
}

function check(name, passed, detail) {
  return { name, passed: Boolean(passed), detail };
}

function strictlyIncreasing(values) {
  return values.every((value, index) => index === 0 || value > values[index - 1]);
}

function sequenceProblem(values) {
  const index = values.findIndex((value, position) => position > 0 && value <= values[position - 1]);
  return index < 0 ? "strictly increasing" : { previous: values[index - 1], current: values[index], index };
}

function sequenceGaps(values) {
  let gaps = 0;
  for (let index = 1; index < values.length; index += 1) gaps += Math.max(0, values[index] - values[index - 1] - 1);
  return gaps;
}

function sameNumbers(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function symmetricDifferenceCount(left, right) {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return [...leftSet].filter((value) => !rightSet.has(value)).length + [...rightSet].filter((value) => !leftSet.has(value)).length;
}

function unique(values) {
  return new Set(values).size === values.length;
}

function countBy(values, selector) {
  return values.reduce((result, value) => ({ ...result, [selector(value)]: (result[selector(value)] ?? 0) + 1 }), {});
}

function summarizeSse(first, resumed) {
  return { disconnected: first.disconnected, firstEvents: first.events.length, resumeAfter: first.lastSequence, resumedEvents: resumed.events.length, terminal: resumed.terminal };
}

function emptyMetrics() {
  return { toolCalls: 0, effectiveToolCalls: 0, distinctTools: 0, toolNames: [], succeededTools: 0, failedTools: 0, deniedTools: 0, confirmationCount: 0, maximumConsecutiveToolCalls: 0, maximumRepeatedFailure: 0, noProgressRatio: 0, failureFingerprints: [], durationMs: 0, eventCount: 0, traceCount: 0, eventGapCount: 0, traceGapCount: 0, duplicateSideEffects: 0, failedToolRecoveryRate: 0 };
}

function redactResourceIndex(raw) {
  return Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== undefined).map(([key, value]) => [key, redactId(value)]));
}

function redactId(value) {
  if (value === undefined) return undefined;
  const prefix = String(value).split("_")[0].replace(/[^a-z0-9]/giu, "").slice(0, 10) || "id";
  return `${prefix}_${createHash("sha256").update(String(value)).digest("hex").slice(0, 12)}`;
}

function manifestHash(value) {
  return createHash("sha256").update(JSON.stringify(canonicalJson(value))).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalJson(value[key])]));
}

function sanitizeEvidence(value) {
  if (Array.isArray(value)) return value.map(sanitizeEvidence);
  if (value === null || typeof value !== "object") return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (/^(?:id|runId|sessionId|projectId|workspaceId|toolCallId|confirmationId)$/u.test(key) && typeof item === "string") result[key] = redactId(item);
    else if (/prompt|apiKey|credential|rawOutput|content|input|output/iu.test(key)) result[key] = "[redacted]";
    else result[key] = sanitizeEvidence(item);
  }
  return result;
}

function sanitizeObservations(value) {
  return sanitizeEvidence(value);
}

function safeError(error) {
  if (error instanceof Error) return { name: error.name, message: bounded(error.message, 2000) };
  return { name: "Error", message: bounded(String(error), 2000) };
}

function bounded(value, maximum = 16_384) {
  const text = String(value ?? "");
  return text.length <= maximum ? text : `${text.slice(0, maximum)}\n[truncated]`;
}

function percentile(sorted, quantile) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * quantile) - 1)];
}

function ratio(numerator, denominator) {
  return denominator === 0 ? 1 : Number((numerator / denominator).toFixed(4));
}

function sum(values, selector) {
  return values.reduce((total, value) => total + Number(selector(value) ?? 0), 0);
}

async function settle(promise, timeoutMs, fallback) {
  return await Promise.race([promise, sleep(timeoutMs).then(() => fallback)]);
}

async function sleep(milliseconds) {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}
