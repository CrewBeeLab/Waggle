export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export interface PackageRef {
  id: string;
  version: string;
}
