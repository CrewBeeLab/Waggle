import type { JsonObject } from "./json.js";

export interface ReleaseRequest {
  readonly packageId: string;
  readonly version: string;
  readonly evidence: JsonObject;
  readonly approvedBy: string;
}

export interface ReleaseRecord {
  readonly id: string;
  readonly packageId: string;
  readonly version: string;
  readonly status: "released" | "rolled_back";
  readonly evidence: JsonObject;
  readonly approvedBy: string;
  readonly createdAt: string;
  readonly rollbackTarget?: string;
}
