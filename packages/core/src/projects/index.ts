export * from "./project-service.js";

export const projectFrameworkPlan = {
  publicMentalModel: "Project",
  internalExecutionModel: "Workspace",
  externalProductTransparency: true,
  defaultWorkspaceCardinality: "project_1_to_1_workspace",
  implementationStatus: "minimal_framework"
} as const;
