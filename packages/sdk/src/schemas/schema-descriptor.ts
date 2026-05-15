export type SdkSchemaRuntime = "zod" | "json_schema";

export interface SdkSchemaDescriptor {
  readonly id: string;
  readonly version: "0.3.0";
  readonly typeName: string;
  readonly runtimes: readonly SdkSchemaRuntime[];
  readonly implementationStatus: "contract_skeleton";
}

export function createSdkSchemaDescriptor(typeName: string, id: string): SdkSchemaDescriptor {
  return {
    id,
    version: "0.3.0",
    typeName,
    runtimes: ["zod", "json_schema"],
    implementationStatus: "contract_skeleton"
  };
}
