import type { RuntimeRunInput } from "@crewbeelab/beeloop-sdk";
import { createPiSessionPlan, type PiNoToolsMode, type PiSessionPlan } from "./pi-adapter.js";
import { createPiCustomToolPlans, type PiCustomToolPlan } from "./pi-tool-factory.js";

export interface PiCreateAgentSessionOptionsPlan {
  readonly cwd: string;
  readonly agentDir: string;
  readonly noTools: PiNoToolsMode;
  readonly tools: readonly string[];
  readonly customTools: readonly PiCustomToolPlan[];
  readonly sessionManager: "SessionManager.inMemory";
  readonly settingsManager: "SettingsManager.inMemory";
  readonly resourceLoader: "locked_beeloop_resource_loader";
  readonly modelRegistry: "beeloop_model_gateway_registry";
  readonly authStorage: "beeloop_model_gateway_short_lived_auth";
  readonly implementationStatus: "contract_skeleton";
}

export interface PiSessionFactoryPlan {
  readonly session: PiSessionPlan;
  readonly options: PiCreateAgentSessionOptionsPlan;
  readonly createAgentSessionCall: "planned_not_invoked";
  readonly implementationStatus: "contract_skeleton";
}

export function createPiSessionFactoryPlan(input: RuntimeRunInput): PiSessionFactoryPlan {
  const optionalCapabilityToken = input.capabilityToken === undefined ? {} : { capabilityToken: input.capabilityToken };
  const session = createPiSessionPlan({
    runId: input.runId,
    runRequest: {
      productId: input.productId,
      sessionId: input.sessionId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      input: { prompt: input.prompt },
      context: input.packageBundle,
      packageRef: { id: input.packageId, version: input.packageVersion },
      callbackUrl: "beeloop-runtime-event-sink"
    },
    ...optionalCapabilityToken,
    packageBundle: input.packageBundle,
    allowedTools: input.allowedTools
  });
  const customTools = createPiCustomToolPlans(input.allowedTools, {
    runId: input.runId,
    packageId: input.packageId,
    sessionId: input.sessionId,
    workspaceId: input.workspaceId,
    actorUserId: input.actorUserId,
    ...optionalCapabilityToken
  });

  return {
    session,
    options: {
      cwd: input.sandbox.cwd,
      agentDir: input.sandbox.agentDir,
      noTools: session.noTools,
      tools: session.activeToolNames,
      customTools,
      sessionManager: "SessionManager.inMemory",
      settingsManager: "SettingsManager.inMemory",
      resourceLoader: "locked_beeloop_resource_loader",
      modelRegistry: "beeloop_model_gateway_registry",
      authStorage: "beeloop_model_gateway_short_lived_auth",
      implementationStatus: "contract_skeleton"
    },
    createAgentSessionCall: "planned_not_invoked",
    implementationStatus: "contract_skeleton"
  };
}
