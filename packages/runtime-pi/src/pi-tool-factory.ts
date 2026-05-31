import type { RunPermissionBoundary, ToolDefinition } from "@crewbeelab/waggle-protocol";

export interface PiToolFactoryContext {
  readonly runId: string;
  readonly packageId: string;
  readonly sessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly runPermissionBoundary: RunPermissionBoundary;
}

export interface PiCustomToolPlan {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly parametersSource: "waggle_tool_definition_input_schema";
  readonly executePath: "RuntimeToolExecutor.execute";
  readonly forwardsRunPermissionBoundary: true;
  readonly returnsRedactedDetailsToModel: true;
  readonly implementationStatus: "contract_skeleton";
}

export function createPiCustomToolPlan(definition: ToolDefinition, _context: PiToolFactoryContext): PiCustomToolPlan {
  return {
    name: definition.name,
    label: definition.name,
    description: definition.description,
    parametersSource: "waggle_tool_definition_input_schema",
    executePath: "RuntimeToolExecutor.execute",
    forwardsRunPermissionBoundary: true,
    returnsRedactedDetailsToModel: true,
    implementationStatus: "contract_skeleton"
  };
}

export function createPiCustomToolPlans(definitions: readonly ToolDefinition[], context: PiToolFactoryContext): readonly PiCustomToolPlan[] {
  return definitions.map((definition) => createPiCustomToolPlan(definition, context));
}
