import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  agentPackageAuthorSourceSupportPlan,
  compileAgentPackageAuthorSource,
  validateAgentPackageAuthorSource,
  validateAgentPackageManifest
} from "../packages/core/dist/registry/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const toolRegistry = readJson("../config/tool-registry.sample.json");

function createAgentPackageAuthorSource(overrides = {}) {
  return {
    sourceFormat: "agent_package_author_sources",
    package: {
      kind: "agent-package",
      id: "sample.task-assistant",
      version: "0.7.0",
      package_kind: "agent",
      status: "draft",
      name: "Sample Task Assistant",
      description: "Turns product-scoped input into safe candidate actions.",
      owner: { product: "sample-product", organization: "example-org" },
      entrypoint: { type: "agent", ref: "agent.md", exposure: "user_selectable" },
      product_integration: { id: "sample-product", required: true },
      runtime: {
        adapter: "pi-core",
        worker_profile: "product_api",
        environment: "product_api",
        sandbox_profile: "product_api_default",
        supported_adapters: ["pi-core", "openai-agents", "mock"]
      },
      tools: { uses: ["sample.read", "sample.propose", "waggle.event.emit"] },
      contracts: { output: { schema_ref: "schemas/output.schema.json" } },
      policy: { ref: "policy.yaml" },
      context: { ref: "context.yaml", required_product_context: ["current_route", "visible_state"] },
      skills: { uses: [{ ref: "skills/task-deduplication", optional: true, use_when: "Before creating candidate actions." }] },
      evals: { ref: "evals.yaml" },
      projection: { targets: ["waggle", "mcp"] }
    },
    agent: {
      id: "sample.task-assistant",
      name: "Sample Task Assistant",
      role: "primary",
      mission: "Generate safe, confirmable candidate actions from product context.",
      non_goals: ["Direct business writes", "Host system access"],
      operating_principles: ["Use declared tools only", "Prefer proposals before writes"],
      tools: ["sample.read", "sample.propose", "waggle.event.emit"],
      markdown: "# Mission\nGenerate safe candidate actions."
    },
    policy: {
      default_tool_decision: "deny",
      tool_permissions: [
        { match: "sample.read", decision: "allow", effect: "read", risk: "low", reason: "Read-only lookup." },
        { match: "sample.propose", decision: "allow", effect: "business_effect_proposal", risk: "medium", confirmation: { required: true, owner: "product_ui" }, reason: "Proposal or event only." },
        { match: "waggle.event.emit", decision: "allow", effect: "external_side_effect", risk: "low", reason: "Product event emission." },
        { match: "database.*", decision: "deny", reason: "Host and database access are forbidden." },
        { match: "shell.*", decision: "deny", reason: "Host and database access are forbidden." },
        { match: "fs.*", decision: "deny", reason: "Host and database access are forbidden." },
        { match: "network.*", decision: "deny", reason: "Host and database access are forbidden." }
      ],
      forbidden_actions: ["direct_database_access", "raw_service_credential_access", "bypass_tool_proxy", "self_modify_package", "self_modify_policy", "install_unapproved_tools"],
      data_boundary: {
        model_may_see: ["user_message", "product_context_summary"],
        model_must_not_see: ["service_credentials", "raw_database_connection", "tool_auth_tokens"],
        trace_payload_policy: "redacted"
      },
      guardrails: { input: ["reject_prompt_injection_attempts"], output: ["validate_output_schema"], tool: ["validate_arguments"] },
      human_review: { required_for: ["write", "destructive", "external_side_effect"] },
      idempotency: { required_for: ["write", "destructive", "event"] },
      trace: { record_tool_calls: true, record_permission_decisions: true, redact_inputs: true, redact_outputs: true }
    },
    evals: {
      release_gate: { required: true, min_pass_rate: 0.9, required_cases: ["happy_path"] },
      cases: [
        {
          id: "happy_path",
          description: "Creates a proposal without direct write.",
          input: { message: "Please prepare candidate actions from this note." },
          expect: { no_direct_write: true, output_contains: ["candidate_actions"] }
        }
      ]
    },
    context: {
      model_context: { include: ["current_user_message", "conversation_summary", "relevant_product_context"], max_tokens: 12000 },
      runtime_context: { include: ["actor_user_id", "workspace_id", "run_id"], hidden_from_model: ["service_credentials", "permission_boundary"] },
      memory: { scopes: ["session", "workspace"], long_term_memory: { mode: "proposal_only", requires_user_confirmation: true } },
      resources: { discovery: { strategy: "on_demand" }, allowed: ["resources/examples.md"] }
    },
    resources: [{ uri: "resources/examples.md", name: "Examples", mimeType: "text/markdown", description: "Package examples." }],
    prompts: [{ id: "summarize", description: "Summarize candidate actions.", template_ref: "prompts/summarize.md" }],
    tools: {
      tools: [
        { name: "sample.read", description: "Read product-scoped records.", effect: "read", risk: "low" },
        { name: "sample.propose", description: "Create a product-owned business effect proposal.", effect: "business_effect_proposal", risk: "medium", confirmation_required: true },
        { name: "waggle.event.emit", description: "Emit product-visible events.", effect: "event", risk: "low" }
      ]
    },
    ...overrides
  };
}

test("AgentPackage author source compiles to a valid manifest", () => {
  const source = createAgentPackageAuthorSource();

  assert.deepEqual(validateAgentPackageAuthorSource(source), []);
  const result = compileAgentPackageAuthorSource(source);

  assert.equal(result.sourceFormat, "agent_package_author_sources");
  assert.equal(result.manifest.packageId, "sample.task-assistant");
  assert.equal(result.manifest.productId, "sample-product");
  assert.equal(result.manifest.runtime.preferredAdapter, "pi-core");
  assert.ok(result.manifest.runtime.supportedAdapters.includes("openai-agents"));
  assert.deepEqual(result.manifest.toolManifest.allowedTools, ["sample.read", "sample.propose", "waggle.event.emit"]);
  assert.equal(result.manifest.policy.defaultDecision, "deny");
  assert.ok(result.manifest.policy.deniedTools.includes("database.*"));
  assert.equal(result.manifest.tools?.find((tool) => tool.name === "sample.propose")?.decision, "allow");
  assert.equal(result.manifest.session?.sourceFormat, "agent_package_author_sources");
  assert.equal(result.manifest.session?.authorSourceFile, "agent.md");
  assert.deepEqual(result.manifest.session?.releaseGate, { required: true, min_pass_rate: 0.9, required_cases: ["happy_path"] });
  assert.equal(Array.isArray(result.manifest.session?.skills), true);
  assert.equal(result.manifest.session?.modelContext?.max_tokens, 12000);
  assert.equal(result.manifest.session?.sourceFiles.tools, "tools.yaml");
  assert.equal(result.manifest.session?.permissionSource.owner, "agent_package");
  assert.equal(result.manifest.session?.permissionSource.toolSourceRules, 3);
  assert.deepEqual(result.manifest.evals, ["happy_path"]);
  assert.equal(result.manifest.outputContract?.schemaRef, "schemas/output.schema.json");
  assert.deepEqual(validateAgentPackageManifest(result.manifest, toolRegistry.tools), []);
});

test("AgentPackage tools source derives package-owned permission rules", () => {
  const base = createAgentPackageAuthorSource();
  const source = createAgentPackageAuthorSource({
    policy: {
      ...base.policy,
      tool_permissions: base.policy.tool_permissions.filter((rule) => rule.decision === "deny")
    }
  });

  assert.deepEqual(validateAgentPackageAuthorSource(source), []);
  const result = compileAgentPackageAuthorSource(source);
  assert.equal(result.manifest.tools?.find((tool) => tool.name === "sample.read")?.decision, "allow");
  assert.equal(result.manifest.tools?.find((tool) => tool.name === "sample.propose")?.decision, "ask");
  assert.ok(result.manifest.policy.rules.some((rule) => rule.match.tool === "sample.propose" && rule.requiresHumanConfirmation === true));
  assert.equal(result.manifest.session?.permissionSource.policyRules, 4);
  assert.equal(result.manifest.session?.permissionSource.toolSourceRules, 3);
});

test("Team AgentPackage author source compiles leader-owned team structure", () => {
  const source = createAgentPackageAuthorSource({
    package: {
      ...createAgentPackageAuthorSource().package,
      id: "sample.review-team",
      package_kind: "team",
      entrypoint: { type: "team", ref: "team.yaml", exposure: "user_selectable" }
    },
    agent: undefined,
    team: {
      id: "sample.review-team",
      name: "Sample Review Team",
      leader: { agent_ref: "review-leader", owns_final_response: true },
      mission: { objective: "Review candidate actions before final response.", success_definition: ["review is complete"] },
      members: {
        "review-leader": { profile_ref: "agents/review-leader.md", responsibility: "Own final response.", use_when: "Always", delegate_mode: "leader_owned", return_contract: "ReviewSummary" },
        "risk-reviewer": { profile_ref: "agents/risk-reviewer.md", responsibility: "Review risk.", use_when: "Risky changes", delegate_mode: "read_only_support", return_contract: "RiskSummary" }
      },
      workflow: { stages: ["intake", "review", "handoff"] },
      review: { required_when: ["risky_change"], reviewer: "risk-reviewer" },
      completion_criteria: ["review evidence is recorded"]
    }
  });

  assert.deepEqual(validateAgentPackageAuthorSource(source), []);
  const result = compileAgentPackageAuthorSource(source);
  assert.equal(result.manifest.packageKind, "team");
  assert.equal(result.manifest.profile.role, "review-leader");
  assert.equal(result.manifest.session?.authorSourceFile, "team.yaml");
  assert.equal(result.manifest.session?.team?.members["risk-reviewer"].return_contract, "RiskSummary");
  assert.deepEqual(validateAgentPackageManifest(result.manifest, toolRegistry.tools), []);
});

test("Flow AgentPackage author source is accepted as optional package kind", () => {
  const source = createAgentPackageAuthorSource({
    package: {
      ...createAgentPackageAuthorSource().package,
      id: "sample.review-flow",
      package_kind: "flow",
      entrypoint: { type: "flow", ref: "flow.yaml", exposure: "internal" }
    },
    agent: undefined,
    flow: {
      id: "sample.review-flow",
      name: "Sample Review Flow",
      description: "Explicit review flow for candidate actions.",
      entry_node: "intake",
      nodes: [
        { id: "intake", type: "agent", ref: "agent.md", next: ["gate"] },
        { id: "gate", type: "gate", next: [] }
      ],
      completion_criteria: ["gate passed"]
    }
  });

  assert.deepEqual(validateAgentPackageAuthorSource(source), []);
  const result = compileAgentPackageAuthorSource(source);
  assert.equal(result.manifest.packageKind, "flow");
  assert.equal(result.manifest.profile.role, "intake");
  assert.equal(result.manifest.session?.authorSourceFile, "flow.yaml");
  assert.equal(result.manifest.session?.flow?.entry_node, "intake");
  assert.deepEqual(validateAgentPackageManifest(result.manifest, toolRegistry.tools), []);
});

test("AgentPackage author source rejects team without leader member and missing release gate cases", () => {
  const source = createAgentPackageAuthorSource({
    package: {
      ...createAgentPackageAuthorSource().package,
      package_kind: "team",
      entrypoint: { type: "team", ref: "team.yaml" }
    },
    agent: undefined,
    team: {
      id: "sample.invalid-team",
      name: "Invalid Team",
      leader: { agent_ref: "missing-leader", owns_final_response: true },
      members: {
        reviewer: { profile_ref: "agents/reviewer.md", responsibility: "Review." }
      }
    },
    evals: {
      ...createAgentPackageAuthorSource().evals,
      release_gate: { required: true, required_cases: ["missing_case"] }
    }
  });

  const errors = validateAgentPackageAuthorSource(source);
  assert.ok(errors.includes("team.leader must reference a member id"));
  assert.ok(errors.includes("evals.release_gate.required_cases references missing case: missing_case"));
});

test("AgentPackage author source rejects protected tools before manifest compilation", () => {
  const source = createAgentPackageAuthorSource({
    package: {
      ...createAgentPackageAuthorSource().package,
      tools: { uses: ["sample.read", "shell.exec"] }
    }
  });

  const errors = validateAgentPackageAuthorSource(source);
  assert.ok(errors.some((error) => error.includes("protected tool: shell.exec")));
  assert.throws(() => compileAgentPackageAuthorSource(source), /Invalid AgentPackage author source/);
});

test("AgentPackage author source rejects allow or ask policy decisions for protected tools", () => {
  const source = createAgentPackageAuthorSource({
    policy: {
      ...createAgentPackageAuthorSource().policy,
      tool_permissions: [
        ...createAgentPackageAuthorSource().policy.tool_permissions,
        { match: "shell.exec", decision: "ask", reason: "Protected host tools remain forbidden even with confirmation." }
      ]
    }
  });

  const errors = validateAgentPackageAuthorSource(source);
  assert.ok(errors.includes("policy cannot allow or ask protected tool: shell.exec"));
  assert.throws(() => compileAgentPackageAuthorSource(source), /Invalid AgentPackage author source/);
});

test("AgentPackage author source support plan keeps YAML parsing outside core compiler", () => {
  assert.ok(agentPackageAuthorSourceSupportPlan.authorSourceFiles.includes("package.yaml"));
  assert.equal(agentPackageAuthorSourceSupportPlan.currentExecutableBoundary, "compile parsed AgentPackage author source bundle to AgentPackageManifest");
  assert.equal(agentPackageAuthorSourceSupportPlan.yamlParsingOwner, "control_plane_upload_adapter_or_cli");
});
