export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

export type ControlPlaneRouteAudience = "product_backend" | "developer_console" | "admin";

export interface ControlPlaneRoute {
  readonly method: HttpMethod;
  readonly path: string;
  readonly ownerModule: string;
  readonly description: string;
  readonly audience: ControlPlaneRouteAudience;
  readonly implementationStatus: "implemented" | "contract_skeleton";
}
