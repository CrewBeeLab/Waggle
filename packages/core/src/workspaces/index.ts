export * from "./path-guard.js";
export * from "./project-file-service.js";
export * from "./project-artifact-service.js";
export * from "./workspace-tools.js";
export * from "./workspace-manager.js";

export const workspaceFrameworkPlan = {
  visibility: "internal_execution_space",
  defaultRole: "project_home",
  defaultCardinality: "one_project_one_default_workspace",
  actionOutlet: "tool_proxy_plus_workspace_guard",
  sandboxIsPrerequisite: false
} as const;
