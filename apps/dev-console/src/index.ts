export interface DeveloperConsoleArea {
  id: string;
  audience: "developer" | "admin" | "internal";
  ordinaryUserVisible: false;
}

export const developerConsoleAreas: DeveloperConsoleArea[] = [
  { id: "overview", audience: "developer", ordinaryUserVisible: false },
  { id: "product-integrations", audience: "admin", ordinaryUserVisible: false },
  { id: "agent-sessions", audience: "developer", ordinaryUserVisible: false },
  { id: "runs", audience: "developer", ordinaryUserVisible: false },
  { id: "run-permission-boundaries", audience: "developer", ordinaryUserVisible: false },
  { id: "tool-calls", audience: "developer", ordinaryUserVisible: false },
  { id: "traces", audience: "developer", ordinaryUserVisible: false },
  { id: "packages", audience: "developer", ordinaryUserVisible: false },
  { id: "tools", audience: "developer", ordinaryUserVisible: false },
  { id: "permissions", audience: "admin", ordinaryUserVisible: false },
  { id: "confirmation-requests", audience: "admin", ordinaryUserVisible: false },
  { id: "business-effect-proposals", audience: "developer", ordinaryUserVisible: false },
  { id: "execution-environments", audience: "admin", ordinaryUserVisible: false },
  { id: "memory", audience: "admin", ordinaryUserVisible: false },
  { id: "sandboxes", audience: "admin", ordinaryUserVisible: false },
  { id: "workers", audience: "admin", ordinaryUserVisible: false },
  { id: "runtime-adapters", audience: "admin", ordinaryUserVisible: false },
  { id: "native-runtime-sessions", audience: "admin", ordinaryUserVisible: false },
  { id: "models", audience: "admin", ordinaryUserVisible: false },
  { id: "evals", audience: "developer", ordinaryUserVisible: false },
  { id: "proposals", audience: "developer", ordinaryUserVisible: false },
  { id: "releases", audience: "admin", ordinaryUserVisible: false },
  { id: "audit-logs", audience: "admin", ordinaryUserVisible: false },
  { id: "explain-tools", audience: "developer", ordinaryUserVisible: false }
];

export const developerConsoleExplainAreas = [
  "permission",
  "run-permission-boundary",
  "sandbox",
  "scheduler",
  "session-world",
  "tool-call"
] as const;

export interface DevConsoleAsset {
  readonly contentType: "text/html; charset=utf-8" | "application/javascript; charset=utf-8";
  readonly body: string;
}

export const devConsoleRuntimeCapabilities = {
  clientSurface: "real_http_first_web_console",
  transport: ["fetch", "sse"],
  apiBoundary: "waggle_control_plane_http_api",
  importsWaggleCore: false,
  ordinaryUserVisible: false,
  supportedViews: ["compatibility", "projects", "packages", "runs", "trace", "tool-calls", "permissions", "workers", "models", "confirmations"]
} as const;

export function createDevConsoleHtml(): DevConsoleAsset {
  return {
    contentType: "text/html; charset=utf-8",
    body: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Waggle Dev Console</title>
    <style>
      :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #10100e; color: #f5efe2; }
      body { margin: 0; min-height: 100vh; background: radial-gradient(circle at top left, rgba(246, 187, 77, 0.16), transparent 32rem), #10100e; }
      header { padding: 1rem 1.25rem; border-bottom: 1px solid rgba(245, 239, 226, 0.12); display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
      main { display: grid; grid-template-columns: minmax(18rem, 24rem) 1fr; gap: 1rem; padding: 1rem; }
      section, form { background: rgba(28, 27, 24, 0.92); border: 1px solid rgba(245, 239, 226, 0.12); border-radius: 14px; padding: 1rem; box-shadow: 0 18px 40px rgba(0, 0, 0, 0.18); }
      h1, h2, h3 { margin: 0 0 .75rem; }
      h1 { font-size: 1.15rem; letter-spacing: .02em; }
      h2 { font-size: .88rem; text-transform: uppercase; color: #f6bb4d; letter-spacing: .1em; }
      label { display: grid; gap: .35rem; margin: .65rem 0; font-size: .82rem; color: #c8bdab; }
      input, textarea, select, button { font: inherit; border-radius: 10px; border: 1px solid rgba(245, 239, 226, 0.16); background: #181713; color: #f5efe2; padding: .62rem .7rem; }
      textarea { min-height: 5rem; resize: vertical; }
      button { cursor: pointer; background: #f6bb4d; color: #21180a; border-color: #f6bb4d; font-weight: 700; }
      button.secondary { background: transparent; color: #f5efe2; border-color: rgba(245, 239, 226, 0.24); }
      button.danger { background: #ef6f6c; border-color: #ef6f6c; color: #210a0a; }
      .stack { display: grid; gap: .75rem; }
      .row { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; }
      .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr)); gap: 1rem; }
      .pill { font-size: .72rem; padding: .25rem .5rem; border: 1px solid rgba(245,239,226,.16); border-radius: 999px; color: #c8bdab; }
      pre { overflow: auto; white-space: pre-wrap; background: #0b0b09; border: 1px solid rgba(245,239,226,.1); border-radius: 12px; padding: .8rem; max-height: 38rem; }
      .events { max-height: 22rem; overflow: auto; }
      .event { border-left: 3px solid #f6bb4d; padding: .5rem .65rem; background: rgba(246,187,77,.06); margin: .45rem 0; border-radius: 8px; }
      .muted { color: #9f9688; }
      @media (max-width: 900px) { main { grid-template-columns: 1fr; } }
    </style>
  </head>
  <body>
    <header>
      <div>
        <h1>Waggle Dev Console</h1>
        <div class="muted">Real HTTP/SSE client for sessions, runs, trace, permissions, workers, models, and confirmations.</div>
      </div>
      <div class="row"><span class="pill">HTTP-first</span><span class="pill">No core imports</span><span class="pill">Developer console</span></div>
    </header>
    <main>
      <aside class="stack">
        <form id="connection-form">
          <h2>Connection</h2>
          <label>Control Plane URL<input id="base-url" value="" placeholder="http://127.0.0.1:8787" /></label>
          <button type="submit">Refresh console</button>
        </form>
        <form id="run-form">
          <h2>Create PI-backed AgentRun</h2>
          <label>Project ID <input id="project-id" placeholder="optional; select existing or create first" /></label>
          <label>AgentPackage ID <input id="package-id" placeholder="sample.agent" /></label>
          <label>Actor Ref <input id="actor-ref" value="dev-console" /></label>
          <label>Task <textarea id="task-input">Create a safe governed run from Waggle Dev Console.</textarea></label>
          <div class="row"><button type="submit">Create + execute run</button><button id="watch-run" class="secondary" type="button">Watch run</button></div>
        </form>
        <form id="run-id-form">
          <h2>Run Inspector</h2>
          <label>Run ID <input id="run-id" placeholder="run_..." /></label>
          <div class="row"><button type="submit">Load evidence</button><button id="cancel-run" class="danger" type="button">Cancel</button></div>
        </form>
        <form id="confirmation-form">
          <h2>Confirmation</h2>
          <label>Confirmation / Proposal ID <input id="confirmation-id" placeholder="proposal_..." /></label>
          <div class="row"><button id="approve-confirmation" type="button">Approve</button><button id="deny-confirmation" class="danger" type="button">Deny</button></div>
        </form>
      </aside>
      <div class="stack">
        <section><h2>Status</h2><div id="status" class="row"></div></section>
        <div class="grid">
          <section><h2>Projects</h2><pre id="projects"></pre></section>
          <section><h2>Packages</h2><pre id="packages"></pre></section>
          <section><h2>Workers / Runtime / Models</h2><pre id="runtime"></pre></section>
        </div>
        <section><h2>Live Run Events</h2><div id="events" class="events"></div></section>
        <div class="grid">
          <section><h2>Trace</h2><pre id="trace"></pre></section>
          <section><h2>Tool Calls</h2><pre id="tool-calls"></pre></section>
          <section><h2>Permissions</h2><pre id="permissions"></pre></section>
          <section><h2>Confirmations</h2><pre id="confirmations"></pre></section>
        </div>
      </div>
    </main>
    <script src="/waggle/console/app.js"></script>
  </body>
</html>`
  };
}

export function createDevConsoleScript(): DevConsoleAsset {
  return {
    contentType: "application/javascript; charset=utf-8",
    body: `(() => {
  const $ = (id) => document.getElementById(id);
  const state = { baseUrl: window.localStorage.getItem("waggle.console.baseUrl") || window.location.origin, eventSource: undefined };
  $("base-url").value = state.baseUrl;

  function api(path, options = {}) {
    return fetch(state.baseUrl.replace(/\/$/, "") + path, { headers: { "content-type": "application/json", ...(options.headers || {}) }, ...options }).then(async (response) => {
      const text = await response.text();
      const body = text.length === 0 ? {} : JSON.parse(text);
      if (!response.ok) throw new Error(JSON.stringify(body));
      return body;
    });
  }

  function write(id, value) { $(id).textContent = JSON.stringify(value, null, 2); }
  function status(label, value) { return '<span class="pill">' + label + ': ' + value + '</span>'; }
  function addEvent(event) {
    const node = document.createElement("div");
    node.className = "event";
    node.textContent = '[' + (event.sequence ?? '?') + '] ' + (event.type ?? 'message') + ' ' + JSON.stringify(event.payload ?? event);
    $("events").prepend(node);
  }

  async function refresh() {
    window.localStorage.setItem("waggle.console.baseUrl", state.baseUrl);
    const [health, compatibility, bootstrap, projects, packages, workers, runtimeAdapters] = await Promise.all([
      api("/waggle/v1/health"),
      api("/waggle/v1/client/compatibility"),
      api("/waggle/v1/client/bootstrap"),
      api("/waggle/v1/projects"),
      api("/waggle/v1/packages"),
      api("/waggle/v1/workers"),
      api("/waggle/v1/runtime-adapters")
    ]);
    $("status").innerHTML = status("health", health.status) + status("eventStream", bootstrap.capabilities.eventStream) + status("runtime", compatibility.runtime.defaultAdapter) + status("storage", compatibility.storage.driver);
    write("projects", projects);
    write("packages", packages);
    write("runtime", { workers, runtimeAdapters, compatibility: compatibility.runtime });
    const firstProject = projects.projects?.[0]?.projectId;
    const firstPackage = packages.packages?.[0]?.packageId;
    if (!$("project-id").value && firstProject) $("project-id").value = firstProject;
    if (!$("package-id").value && firstPackage) $("package-id").value = firstPackage;
  }

  async function loadEvidence(runId) {
    if (!runId) return;
    const [trace, toolCalls, permissions, confirmations] = await Promise.all([
      api('/waggle/v1/runs/' + encodeURIComponent(runId) + '/trace'),
      api('/waggle/v1/runs/' + encodeURIComponent(runId) + '/tool-calls'),
      api('/waggle/v1/runs/' + encodeURIComponent(runId) + '/permissions'),
      api('/waggle/v1/runs/' + encodeURIComponent(runId) + '/confirmations')
    ]);
    write("trace", trace);
    write("tool-calls", toolCalls);
    write("permissions", permissions);
    write("confirmations", confirmations);
  }

  function watch(runId) {
    if (!runId) return;
    if (state.eventSource) state.eventSource.close();
    $("events").textContent = "";
    const url = state.baseUrl.replace(/\/$/, "") + '/waggle/v1/runs/' + encodeURIComponent(runId) + '/events/stream';
    state.eventSource = new EventSource(url);
    state.eventSource.onmessage = (message) => {
      const event = JSON.parse(message.data);
      addEvent(event);
      if (["run.succeeded", "run.failed", "run.cancelled", "run.expired"].includes(event.type)) {
        state.eventSource.close();
        loadEvidence(runId).catch(console.error);
      }
    };
    state.eventSource.onerror = () => addEvent({ type: "event-stream.error", payload: { runId } });
  }

  $("connection-form").addEventListener("submit", (event) => { event.preventDefault(); state.baseUrl = $("base-url").value || window.location.origin; refresh().catch((error) => alert(error.message)); });
  $("run-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const projectId = $("project-id").value.trim();
    const agentPackageId = $("package-id").value.trim();
    const actorRef = $("actor-ref").value.trim() || "dev-console";
    const task = $("task-input").value.trim();
    if (!projectId || !agentPackageId || !task) return alert("projectId, agentPackageId, and task are required");
    const created = await api('/waggle/v1/projects/' + encodeURIComponent(projectId) + '/runs', { method: "POST", body: JSON.stringify({ agentPackageId, actorRef, input: { task, client: "waggle-dev-console" }, idempotencyKey: 'console_' + Date.now() }) });
    $("run-id").value = created.runId;
    addEvent({ type: "run.created", payload: created });
    await api('/waggle/v1/runs/' + encodeURIComponent(created.runId) + '/execute', { method: "POST", body: JSON.stringify({}) });
    watch(created.runId);
  });
  $("run-id-form").addEventListener("submit", (event) => { event.preventDefault(); loadEvidence($("run-id").value.trim()).catch((error) => alert(error.message)); });
  $("watch-run").addEventListener("click", () => watch($("run-id").value.trim()));
  $("cancel-run").addEventListener("click", async () => { const runId = $("run-id").value.trim(); if (runId) { await api('/waggle/v1/runs/' + encodeURIComponent(runId) + '/cancel', { method: "POST", body: JSON.stringify({ reason: "cancelled_from_dev_console" }) }); await loadEvidence(runId); } });
  $("approve-confirmation").addEventListener("click", () => decide("approve"));
  $("deny-confirmation").addEventListener("click", () => decide("deny"));
  async function decide(decision) {
    const runId = $("run-id").value.trim();
    const confirmationId = $("confirmation-id").value.trim();
    if (!runId || !confirmationId) return alert("runId and confirmationId are required");
    await api('/waggle/v1/runs/' + encodeURIComponent(runId) + '/confirmations/' + encodeURIComponent(confirmationId) + '/decide', { method: "POST", body: JSON.stringify({ decision, decidedBy: "waggle-dev-console" }) });
    await loadEvidence(runId);
  }

  refresh().catch((error) => { $("status").textContent = error.message; });
})();`
  };
}
