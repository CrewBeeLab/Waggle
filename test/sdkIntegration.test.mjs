import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";

const sdkClientModuleUrl = new URL("../../waggle-sdk/dist/client/index.js", import.meta.url);
const sdkInteractiveModuleUrl = new URL("../../waggle-sdk/dist/interactive/index.js", import.meta.url);
const sdkDoctorModuleUrl = new URL("../../waggle-sdk/dist/doctor/index.js", import.meta.url);
const sdkBuilt = existsSync(sdkClientModuleUrl) && existsSync(sdkInteractiveModuleUrl) && existsSync(sdkDoctorModuleUrl);
const localFauxModel = { providerId: "local_faux", model: "local-deterministic-runtime" };

test("waggle-sdk drives Waggle Project, Run, Events, Evidence, and Doctor APIs", { skip: sdkBuilt ? false : "sibling waggle-sdk/dist is required for cross-repo SDK integration" }, async () => {
  const [{ createWaggleClient }, { createWaggleInteractiveClient }, { runWaggleDoctor }] = await Promise.all([
    import(sdkClientModuleUrl.href),
    import(sdkInteractiveModuleUrl.href),
    import(sdkDoctorModuleUrl.href)
  ]);
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-sdk-integration-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const { app } = await createControlPlaneApp({ config });
  try {
    const fetchForTesting = createFastifyFetch(app);
    const sdk = createWaggleClient({ baseUrl: "https://waggle-sdk-integration.test", fetch: fetchForTesting, auth: { type: "none" }, maxRetries: 0 });
    const interactive = createWaggleInteractiveClient({ apiBaseUrl: "https://waggle-sdk-integration.test", auth: { type: "none" }, fetchForTesting, stream: { preferred: "polling", pollingIntervalMs: 0 } });

    const compatibility = await sdk.compatibility.check();
    assert.equal(compatibility.compatible, true);
    const doctor = await runWaggleDoctor(sdk);
    assert.equal(doctor.status, "ok");

    const projectResponse = await sdk.projects.upsert({
      displayName: "Honeydo SDK Integration Project",
      templateId: "product-provider-default",
      external: {
        provider: "honeydo",
        tenantRef: "honeydo-user-yong",
        projectRef: "default",
        externalRef: "honeydo:user:yong:sdk-integration"
      },
      policy: {
        memorySharing: "within_project",
        artifactSharing: "within_project",
        defaultAccessMode: "staged_write",
        confirmation: { defaultDecision: "ask", destructiveWrite: "ask", shellCommand: "deny", businessEffect: "ask" },
        capabilities: { filesystem: "staged_write", shell: "deny", network: "product_only" }
      }
    });
    assert.equal(projectResponse.status, "created");
    assert.equal(projectResponse.project.external?.provider, "honeydo");
    assert.equal(projectResponse.project.metadata?.createdFromTemplate, "product-provider-default");
    assert.equal("kind" in projectResponse.project, false);
    assert.equal("source" in projectResponse.project, false);
    assert.equal("workspace" in projectResponse.project, false);
    assert.equal("defaultWorkspaceId" in projectResponse.project, false);

    const projectDoctor = await sdk.projects.doctor(projectResponse.project.projectId);
    assert.equal(projectDoctor.status, "ok");
    assert.equal(projectDoctor.project.projectId, projectResponse.project.projectId);
    assert.equal("defaultWorkspaceId" in projectDoctor.project, false);

    const packages = await sdk.projects.agentPackages(projectResponse.project.projectId);
    assert.ok(packages.packages.some((candidate) => candidate.packageId === "sample.assistant"));

    const projectRun = await sdk.runs.create({
      projectId: projectResponse.project.projectId,
      agentPackageId: "sample.assistant",
      actorRef: "user:yong",
      input: { task: "Create a Project-first run through the public SDK" },
      idempotencyKey: "sdk-integration-project-run-001"
    });
    assert.equal(projectRun.projectId, projectResponse.project.projectId);
    assert.equal("workspaceId" in projectRun, false);
    assert.equal("workspaceViewId" in projectRun, false);

    const projectRunEvents = await collectAsync(sdk.runs.events(projectRun.runId));
    assert.ok(projectRunEvents.some((event) => event.type === "run.worker_scheduled"));
    const projectRunEvidence = await sdk.runs.evidence(projectRun.runId);
    assert.equal(projectRunEvidence.run.runId, projectRun.runId);
    assert.equal(projectRunEvidence.redaction.secretsIncluded, false);
    assert.equal("workspaceId" in projectRunEvidence.run, false);

    const sessionResponse = await sdk.projects.createSession(projectResponse.project.projectId, { agentPackageId: "sample.assistant", actorRef: "user:yong" });
    const sessionId = sessionResponse.session.id;
    const sessionRun = await sdk.runs.createForSession({ sessionId, input: { type: "message", message: "Execute through SDK against Waggle" }, model: localFauxModel });
    await sdk.runs.execute(sessionRun.id, { workerId: "worker_sdk_integration", poolId: "pool_sdk_integration" });
    const executedRun = await sdk.runs.get(sessionRun.id);
    assert.equal(executedRun.status, "succeeded");
    assert.equal("workspaceId" in executedRun, false);
    assert.ok(executedRun.resultSummary.finalText.includes("PI core loop completed run"));

    const states = await collectAsync(interactive.watchRun(sessionRun.id));
    assert.equal(states.at(-1)?.status, "succeeded");
    assert.equal(states.at(-1)?.completed, true);
    const interactiveEvidence = await interactive.fetchEvidence(sessionRun.id);
    assert.equal(interactiveEvidence.run.id, sessionRun.id);
    assert.ok(interactiveEvidence.events.some((event) => event.kind === "run_event" && event.type === "run.succeeded"));
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

async function collectAsync(iterable) {
  const collected = [];
  for await (const item of iterable) collected.push(item);
  return collected;
}

function createFastifyFetch(app) {
  return async function fetchForFastify(url, init = {}) {
    const parsed = new URL(String(url));
    const response = await app.inject({
      method: init.method ?? "GET",
      url: `${parsed.pathname}${parsed.search}`,
      headers: headersFromInit(init.headers),
      payload: init.body
    });
    return new Response(response.body, { status: response.statusCode, headers: responseHeaders(response.headers) });
  };
}

function headersFromInit(headers) {
  if (headers === undefined) return undefined;
  return Object.fromEntries(new Headers(headers).entries());
}

function responseHeaders(headers) {
  const result = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) result.append(key, String(item));
      continue;
    }
    result.set(key, String(value));
  }
  return result;
}
