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

const toolRegistry = readJson("../config/tool-registry.sample.v0.5.json");

function createAgentPackageAuthorSource(overrides = {}) {
  return {
    sourceFormat: "agent_package_author_sources",
    package: {
      kind: "agent-package",
      id: "sample.task-assistant",
      version: "0.2.0",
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
      tools: { uses: ["sample.read", "sample.propose", "beeloop.event.emit"] },
      contracts: { output: { schema_ref: "schemas/output.schema.json" } },
      policy: { ref: "policy.yaml" },
      context: { ref: "context.yaml", required_product_context: ["current_route", "visible_state"] },
      evals: { ref: "evals.yaml" },
      projection: { targets: ["beeloop", "mcp"] }
    },
    agent: {
      id: "sample.task-assistant",
      name: "Sample Task Assistant",
      role: "primary",
      mission: "Generate safe, confirmable candidate actions from product context.",
      non_goals: ["Direct business writes", "Host system access"],
      operating_principles: ["Use declared tools only", "Prefer proposals before writes"],
      tools: ["sample.read", "sample.propose", "beeloop.event.emit"],
      markdown: "# Mission\nGenerate safe candidate actions."
    },
    policy: {
      permissions: {
        default_tool_decision: "deny",
        rules: [
          { tools: ["sample.read"], decision: "allow", reason: "Read-only lookup." },
          { tools: ["sample.propose", "beeloop.event.emit"], decision: "allow", reason: "Proposal or event only." },
          { tools: ["database.*", "shell.*", "fs.*", "network.*"], decision: "deny", reason: "Host and database access are forbidden." }
        ]
      },
      approval: { required_for: ["write", "destructive", "business_effect_commit"] },
      idempotency: { required_for: ["write", "destructive", "event"] },
      trace: { record_tool_calls: true, record_permission_decisions: true, redact_inputs: true, redact_outputs: true }
    },
    evals: {
      cases: [
        {
          id: "happy_path",
          description: "Creates a proposal without direct write.",
          input: { message: "Please prepare candidate actions from this note." },
          expect: { no_direct_write: true, output_contains: ["candidate_actions"] }
        }
      ]
    },
    ...overrides
  };
}

test("AgentPackage author source compiles to a valid v0.5 manifest", () => {
  const source = createAgentPackageAuthorSource();

  assert.deepEqual(validateAgentPackageAuthorSource(source), []);
  const result = compileAgentPackageAuthorSource(source);

  assert.equal(result.sourceFormat, "agent_package_author_sources");
  assert.equal(result.compiledSchemaVersion, "beeloop.agent-package.v0.5");
  assert.equal(result.manifest.schemaVersion, "beeloop.agent-package.v0.5");
  assert.equal(result.manifest.packageId, "sample.task-assistant");
  assert.equal(result.manifest.productId, "sample-product");
  assert.equal(result.manifest.runtime.preferredAdapter, "pi");
  assert.ok(result.manifest.runtime.supportedAdapters.includes("openai-agents"));
  assert.deepEqual(result.manifest.toolManifest.allowedTools, ["sample.read", "sample.propose", "beeloop.event.emit"]);
  assert.equal(result.manifest.policy.defaultDecision, "deny");
  assert.ok(result.manifest.policy.deniedTools.includes("database.*"));
  assert.deepEqual(result.manifest.evals, ["happy_path"]);
  assert.equal(result.manifest.outputContract?.schemaRef, "schemas/output.schema.json");
  assert.deepEqual(validateAgentPackageManifest(result.manifest, toolRegistry.tools), []);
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

test("AgentPackage author source support plan keeps YAML parsing outside core compiler", () => {
  assert.ok(agentPackageAuthorSourceSupportPlan.authorSourceFiles.includes("package.yaml"));
  assert.equal(agentPackageAuthorSourceSupportPlan.currentExecutableBoundary, "compile parsed AgentPackage author source bundle to beeloop.agent-package.v0.5 manifest");
  assert.equal(agentPackageAuthorSourceSupportPlan.yamlParsingOwner, "control_plane_upload_adapter_or_cli");
});
