import { piAdapterSecurityConfig } from "./pi-adapter.js";
import { piEventBridgePlan } from "./pi-event-bridge.js";
import { piPackageResourceLoaderPlan } from "./pi-resource-loader.js";
import { piToolBridgePlan } from "./pi-tool-bridge.js";

export const piSessionLifecycle = [
  "create sandbox-scoped PI session config",
  "load signed read-only package resources",
  "tool-enabled runs use noTools: builtin with exact BeeLoop custom tool names",
  "no-tool runs use noTools: all",
  "disable untrusted extension discovery",
  "use SessionManager.inMemory and SettingsManager.inMemory",
  "attach BeeLoop Tool Proxy bridge",
  "attach BeeLoop Model Gateway boundary",
  "stream translated PI events",
  "close session before sandbox teardown"
] as const;

export interface PiSessionManagerPlan {
  readonly runtimeAdapter: "pi";
  readonly security: typeof piAdapterSecurityConfig;
  readonly resourceLoader: typeof piPackageResourceLoaderPlan.loader;
  readonly toolBridge: typeof piToolBridgePlan.bridge;
  readonly eventBridge: typeof piEventBridgePlan.bridge;
  readonly sessionManager: "SessionManager.inMemory";
  readonly settingsManager: "SettingsManager.inMemory";
  readonly implementationStatus: "contract_skeleton";
}

export const piSessionManagerPlan: PiSessionManagerPlan = {
  runtimeAdapter: "pi",
  security: piAdapterSecurityConfig,
  resourceLoader: piPackageResourceLoaderPlan.loader,
  toolBridge: piToolBridgePlan.bridge,
  eventBridge: piEventBridgePlan.bridge,
  sessionManager: "SessionManager.inMemory",
  settingsManager: "SettingsManager.inMemory",
  implementationStatus: "contract_skeleton"
};
