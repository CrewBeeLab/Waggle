export type BeeLoopMvpTableName =
  | "product_integrations"
  | "agent_packages"
  | "agent_package_versions"
  | "agent_sessions"
  | "agent_runs"
  | "run_permission_snapshots"
  | "tool_definitions"
  | "tool_calls"
  | "permission_decisions"
  | "trace_events"
  | "audit_records";

export interface PostgresTableContract {
  readonly name: BeeLoopMvpTableName;
  readonly primaryKey: string;
  readonly jsonColumns: readonly string[];
  readonly ownsBusinessData: false;
  readonly implementationStatus: "contract_skeleton";
}

export const beeloopMvpPostgresTables: readonly PostgresTableContract[] = [
  { name: "product_integrations", primaryKey: "product_id", jsonColumns: ["manifest"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_packages", primaryKey: "package_id", jsonColumns: ["latest_manifest"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_package_versions", primaryKey: "id", jsonColumns: ["manifest", "hashes"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_sessions", primaryKey: "id", jsonColumns: ["package_ref", "metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_runs", primaryKey: "id", jsonColumns: ["package_ref", "input_ref", "metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "run_permission_snapshots", primaryKey: "run_id", jsonColumns: ["package_ref", "allowed_tools", "denied_tools", "ask_tools", "confirmation_rules", "sandbox_rules"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "tool_definitions", primaryKey: "name", jsonColumns: ["definition"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "tool_calls", primaryKey: "id", jsonColumns: ["input", "output", "redactions"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "permission_decisions", primaryKey: "id", jsonColumns: ["details"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "trace_events", primaryKey: "id", jsonColumns: ["payload"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "audit_records", primaryKey: "id", jsonColumns: ["subject", "details"], ownsBusinessData: false, implementationStatus: "contract_skeleton" }
] as const;

export const beeloopMvpStorageInvariants = [
  "Postgres stores BeeLoop harness metadata and redacted execution evidence only",
  "Product business objects stay in Product Backend databases",
  "RunnerWorker and sandbox processes never receive direct Postgres credentials",
  "Tool calls persist permission, trace, and audit evidence before product-visible completion"
] as const;
