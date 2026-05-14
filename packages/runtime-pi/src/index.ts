export interface PiAdapterSecurityConfig {
  noTools: "all";
  disableBuiltinTools: true;
  disableExtensionDiscovery: true;
  signedPackageResourceLoader: true;
  modelGatewayOnly: true;
  toolProxyOnly: true;
}

export const piAdapterSecurityConfig: PiAdapterSecurityConfig = {
  noTools: "all",
  disableBuiltinTools: true,
  disableExtensionDiscovery: true,
  signedPackageResourceLoader: true,
  modelGatewayOnly: true,
  toolProxyOnly: true
};

export const piAdapterResponsibilities = [
  "map BeeLoop RunRequest to PI session",
  "disable PI built-in tools",
  "disable untrusted extension discovery",
  "inject BeeLoop Tool Proxy only",
  "route model access through Model Gateway",
  "intercept tool calls before execution",
  "translate PI events to BeeLoop events"
] as const;
