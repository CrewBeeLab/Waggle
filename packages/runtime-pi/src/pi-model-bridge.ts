import type { Api, Message, Model } from "@earendil-works/pi-ai";
import type { RuntimeModelSelection } from "@crewbeelab/waggle-protocol";

export interface PiAiImportedTypes {
  readonly model: Model<Api>;
  readonly message: Message;
}

export const piAiRealImportPlan = {
  packageName: "@earendil-works/pi-ai",
  typeImports: ["Model", "Message"],
  rawProviderKeysAvailableToRunner: false,
  implementationStatus: "contract_skeleton"
} as const;

export type PiModelBridgeLayer = "pi-core" | "pi-coding-sdk";

export interface PiModelBridgePlan {
  readonly providerId: string;
  readonly model: string;
  readonly baseUrl?: string;
  readonly credentialRef?: RuntimeModelSelection["credentialRef"];
  readonly supportedLayers: readonly PiModelBridgeLayer[];
  readonly piAiPackage: "@earendil-works/pi-ai";
  readonly modelGatewayRegistry: "waggle_model_gateway_registry";
  readonly authStorage: "waggle_model_gateway_short_lived_auth";
  readonly rawProviderKeysAvailableToRunner: false;
  readonly realImportPlan: typeof piAiRealImportPlan;
  readonly implementationStatus: "contract_skeleton";
}

export function createPiModelBridgePlan(model: RuntimeModelSelection): PiModelBridgePlan {
  return {
    providerId: model.providerId,
    model: model.model,
    ...(model.baseUrl === undefined ? {} : { baseUrl: model.baseUrl }),
    ...(model.credentialRef === undefined ? {} : { credentialRef: model.credentialRef }),
    supportedLayers: ["pi-core", "pi-coding-sdk"],
    piAiPackage: "@earendil-works/pi-ai",
    modelGatewayRegistry: "waggle_model_gateway_registry",
    authStorage: "waggle_model_gateway_short_lived_auth",
    rawProviderKeysAvailableToRunner: false,
    realImportPlan: piAiRealImportPlan,
    implementationStatus: "contract_skeleton"
  };
}
