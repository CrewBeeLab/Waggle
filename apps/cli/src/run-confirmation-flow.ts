import { createInterface } from "node:readline/promises";
import type { JsonObject } from "@crewbeelab/waggle-sdk/contracts";
import type { WaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

export interface RunConfirmationFlowOptions {
  readonly actor: string;
  readonly nonInteractive: boolean;
  readonly autoDeny: boolean;
}

export type CliEventEmitter = (value: JsonObject) => void;

export async function handlePendingRunConfirmations(input: { readonly client: WaggleInteractiveClient; readonly options: RunConfirmationFlowOptions; readonly runId: string; readonly handledConfirmations: Set<string>; readonly emit: CliEventEmitter }): Promise<"continue" | "stop"> {
  const response = await input.client.sdk.runs.confirmations(input.runId).catch(() => ({ confirmations: [] as readonly JsonObject[] }));
  const pending = response.confirmations.filter((confirmation) => isPendingConfirmation(confirmation) && !input.handledConfirmations.has(readConfirmationId(confirmation)));
  for (const confirmation of pending) {
    const confirmationId = readConfirmationId(confirmation);
    input.handledConfirmations.add(confirmationId);
    if (input.options.nonInteractive) {
      input.emit({ type: "confirmation.required", runId: input.runId, confirmationId, mode: "non_interactive_pending" });
      process.exitCode = process.exitCode ?? 2;
      return "stop";
    }
    const decision = input.options.autoDeny ? "deny" : await promptConfirmationDecision(confirmation);
    const reason = input.options.autoDeny ? "auto-deny requested by CLI" : "decided from waggle CLI";
    const result = await input.client.decideConfirmation(input.runId, confirmationId, { decision, decidedBy: input.options.actor, reason });
    input.emit({ type: "confirmation.decided", runId: input.runId, confirmationId, decision, result: jsonRecordOrEmpty(result) });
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
