import { PiCodingSdkAdapter, type PiCodingSdkAdapterDepsPlan, type PiCodingSdkAdapterExecutionPlan } from "@crewbeelab/beeloop-runtime-pi";
import type { RunnerRunEnvelope } from "./load-run-envelope.js";

export interface RunPiCodingSdkPlan {
  readonly adapter: "pi-coding-sdk";
  readonly productionDefault: false;
  readonly allowedUseCases: readonly ["local_dev", "debug", "developer_console_playground", "prototype"];
  readonly usesCreateAgentSession: "planned_not_invoked";
  readonly noToolsPolicy: "builtin_when_custom_tools_exist_all_only_for_pure_chat";
  readonly executesPiSdk: false;
  readonly implementationStatus: "contract_skeleton";
}

export const runPiCodingSdkPlan: RunPiCodingSdkPlan = {
  adapter: "pi-coding-sdk",
  productionDefault: false,
  allowedUseCases: ["local_dev", "debug", "developer_console_playground", "prototype"],
  usesCreateAgentSession: "planned_not_invoked",
  noToolsPolicy: "builtin_when_custom_tools_exist_all_only_for_pure_chat",
  executesPiSdk: false,
  implementationStatus: "contract_skeleton"
};

export function createRunPiCodingSdkExecutionPlan(envelope: RunnerRunEnvelope): PiCodingSdkAdapterExecutionPlan {
  const deps: PiCodingSdkAdapterDepsPlan = {
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    packageLoader: "BeeLoop Package Registry compiled bundle",
    modelGateway: "BeeLoop Model Gateway"
  };

  return new PiCodingSdkAdapter(deps).createExecutionPlan(envelope.runtimeInput);
}
