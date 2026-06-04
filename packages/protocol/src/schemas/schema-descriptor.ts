export type SdkSchemaRuntime = "zod" | "json_schema";

export interface SdkSchemaDescriptor {
  readonly id: string;
  readonly typeName: string;
  readonly runtimes: readonly SdkSchemaRuntime[];
}

export function createSdkSchemaDescriptor(typeName: string, id: string): SdkSchemaDescriptor {
  return {
    id,
    typeName,
    runtimes: ["zod", "json_schema"]
  };
}
