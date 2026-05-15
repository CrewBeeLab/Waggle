import type { RuntimeAdapter } from "@crewbeelab/beeloop-sdk";

export interface RuntimeAdapterRegistration {
  readonly id: RuntimeAdapter["id"];
  readonly runtimePackage: string;
  readonly dependencyDirection: "core_to_adapter_forbidden";
  readonly implementationStatus: "contract_skeleton";
}

export const runtimeAdapterRegistrations: readonly RuntimeAdapterRegistration[] = [
  {
    id: "pi",
    runtimePackage: "@crewbeelab/beeloop-runtime-pi",
    dependencyDirection: "core_to_adapter_forbidden",
    implementationStatus: "contract_skeleton"
  }
];

export function listRuntimeAdapterIds(registrations: readonly RuntimeAdapterRegistration[] = runtimeAdapterRegistrations): readonly string[] {
  return registrations.map((registration) => registration.id);
}
