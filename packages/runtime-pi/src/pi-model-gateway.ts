import type { RuntimeModelSelection } from "@crewbeelab/beeloop-sdk";

export interface PiModelGatewayBindingPlan {
  readonly provider: RuntimeModelSelection["provider"];
  readonly model: string;
  readonly authStorage: "beeloop_model_gateway_short_lived_auth";
  readonly modelRegistry: "beeloop_model_gateway_registry";
  readonly rawProviderKeysAvailableToRunner: false;
  readonly signedInternalProviderBridge: "allowed_if_signed";
  readonly implementationStatus: "contract_skeleton";
}

export function createPiModelGatewayBindingPlan(model: RuntimeModelSelection): PiModelGatewayBindingPlan {
  return {
    provider: model.provider,
    model: model.model,
    authStorage: "beeloop_model_gateway_short_lived_auth",
    modelRegistry: "beeloop_model_gateway_registry",
    rawProviderKeysAvailableToRunner: false,
    signedInternalProviderBridge: "allowed_if_signed",
    implementationStatus: "contract_skeleton"
  };
}
