export interface ControlPlanePluginPlan {
  readonly id: string;
  readonly purpose: string;
  readonly registers: readonly string[];
  readonly guards: readonly string[];
}
