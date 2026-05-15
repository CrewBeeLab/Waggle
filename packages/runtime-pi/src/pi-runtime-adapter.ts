import type { RuntimeRunInput } from "@crewbeelab/beeloop-sdk";
import { createPiModelGatewayBindingPlan, type PiModelGatewayBindingPlan } from "./pi-model-gateway.js";
import { piPackageResourceLoaderPlan } from "./pi-resource-loader.js";
import { piSettingsPlan } from "./pi-settings.js";
import { createPiSessionFactoryPlan, type PiSessionFactoryPlan } from "./pi-session-factory.js";

export interface PiRuntimeAdapterDepsPlan {
  readonly toolExecutor: "RuntimeToolExecutor";
  readonly eventSink: "RuntimeEventSink";
  readonly packageLoader: "BeeLoop Package Registry compiled bundle";
  readonly modelGateway: "BeeLoop Model Gateway";
}

export interface PiRuntimeAdapterExecutionPlan {
  readonly runtimeAdapter: "pi";
  readonly runId: string;
  readonly sessionFactory: PiSessionFactoryPlan;
  readonly resourceLoader: typeof piPackageResourceLoaderPlan;
  readonly settings: typeof piSettingsPlan;
  readonly modelGateway: PiModelGatewayBindingPlan;
  readonly executesPiSdk: false;
  readonly implementationStatus: "contract_skeleton";
}

export class PiRuntimeAdapter {
  readonly id = "pi";
  readonly implementationStatus = "contract_skeleton";

  constructor(readonly deps: PiRuntimeAdapterDepsPlan) {}

  createExecutionPlan(input: RuntimeRunInput): PiRuntimeAdapterExecutionPlan {
    return {
      runtimeAdapter: "pi",
      runId: input.runId,
      sessionFactory: createPiSessionFactoryPlan(input),
      resourceLoader: piPackageResourceLoaderPlan,
      settings: piSettingsPlan,
      modelGateway: createPiModelGatewayBindingPlan(input.model),
      executesPiSdk: false,
      implementationStatus: "contract_skeleton"
    };
  }
}
