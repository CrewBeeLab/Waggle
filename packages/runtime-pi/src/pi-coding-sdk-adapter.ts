import { createAgentSession, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import type { RuntimeRunInput } from "@crewbeelab/waggle-protocol";
import { createPiModelGatewayBindingPlan, type PiModelGatewayBindingPlan } from "./pi-model-gateway.js";
import { piPackageResourceLoaderPlan } from "./pi-resource-loader.js";
import { piSettingsPlan } from "./pi-settings.js";
import { createPiSessionFactoryPlan, type PiSessionFactoryPlan } from "./pi-session-factory.js";

export const piCodingSdkValueImports = {
  createAgentSession,
  SessionManager,
  SettingsManager
} as const;

export const piCodingSdkRealImportPlan = {
  packageName: "@earendil-works/pi-coding-agent",
  valueImports: ["createAgentSession", "SessionManager", "SettingsManager"],
  executesPiSdk: false,
  implementationStatus: "contract_skeleton"
} as const;

export type PiCodingSdkUseCase = "local_dev" | "debug" | "developer_console_playground" | "prototype";

export interface PiCodingSdkAdapterDepsPlan {
  readonly toolExecutor: "RuntimeToolExecutor";
  readonly eventSink: "RuntimeEventSink";
  readonly packageLoader: "Waggle Package Registry compiled bundle";
  readonly modelGateway: "Waggle Model Gateway";
}

export interface PiCodingSdkAdapterExecutionPlan {
  readonly adapter: "pi-coding-sdk";
  readonly layer: "coding_sdk";
  readonly productionDefault: false;
  readonly allowedUseCases: readonly PiCodingSdkUseCase[];
  readonly packageName: "@earendil-works/pi-coding-agent";
  readonly runId: string;
  readonly createAgentSession: "planned_not_invoked";
  readonly noToolsPolicy: "builtin_when_custom_tools_exist_all_only_for_pure_chat";
  readonly defaultDiscovery: "disabled_or_replaced_by_locked_loader";
  readonly sessionFactory: PiSessionFactoryPlan;
  readonly resourceLoader: typeof piPackageResourceLoaderPlan;
  readonly settings: typeof piSettingsPlan;
  readonly modelGateway: PiModelGatewayBindingPlan;
  readonly executesPiSdk: false;
  readonly realImportPlan: typeof piCodingSdkRealImportPlan;
  readonly implementationStatus: "contract_skeleton";
}

export class PiCodingSdkAdapter {
  readonly id = "pi-coding-sdk";
  readonly kind = "pi-coding-sdk";
  readonly layer = "coding_sdk";
  readonly productionDefault = false;
  readonly implementationStatus = "contract_skeleton";

  constructor(readonly deps: PiCodingSdkAdapterDepsPlan) {}

  createExecutionPlan(input: RuntimeRunInput): PiCodingSdkAdapterExecutionPlan {
    return {
      adapter: "pi-coding-sdk",
      layer: "coding_sdk",
      productionDefault: false,
      allowedUseCases: ["local_dev", "debug", "developer_console_playground", "prototype"],
      packageName: "@earendil-works/pi-coding-agent",
      runId: input.runId,
      createAgentSession: "planned_not_invoked",
      noToolsPolicy: "builtin_when_custom_tools_exist_all_only_for_pure_chat",
      defaultDiscovery: "disabled_or_replaced_by_locked_loader",
      sessionFactory: createPiSessionFactoryPlan(input),
      resourceLoader: piPackageResourceLoaderPlan,
      settings: piSettingsPlan,
      modelGateway: createPiModelGatewayBindingPlan(input.model),
      executesPiSdk: false,
      realImportPlan: piCodingSdkRealImportPlan,
      implementationStatus: "contract_skeleton"
    };
  }
}
