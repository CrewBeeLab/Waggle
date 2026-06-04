import type { RuntimeAdapter } from "./runtime-adapter.js";

export interface RuntimeAdapterRegistration {
  readonly id: RuntimeAdapter["id"];
  readonly runtimePackage: string;
  readonly dependencyDirection: "core_to_adapter_forbidden";
}

export const runtimeAdapterRegistrations: readonly RuntimeAdapterRegistration[] = [
  {
    id: "pi-core",
    runtimePackage: "@crewbeelab/waggle-runtime-pi",
    dependencyDirection: "core_to_adapter_forbidden"
  },
  {
    id: "pi-coding-sdk",
    runtimePackage: "@crewbeelab/waggle-runtime-pi",
    dependencyDirection: "core_to_adapter_forbidden"
  }
];

export function listRuntimeAdapterIds(registrations: readonly RuntimeAdapterRegistration[] = runtimeAdapterRegistrations): readonly string[] {
  return registrations.map((registration) => registration.id);
}
