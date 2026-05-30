export * from "./context-section.js";
export * from "./context-packager.js";

export const contextModuleResponsibilities = [
  "build deterministic run context",
  "respect safety and permission priority order",
  "include product-owned business context without giving Agent direct database access",
  "include approved memory recall only",
  "record context packing summary for trace"
] as const;
