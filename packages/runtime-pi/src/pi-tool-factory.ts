import type { CapabilityToken, ToolDefinition } from "@crewbeelab/beeloop-sdk";

export interface PiToolFactoryContext {
  readonly runId: string;
  readonly packageId: string;
  readonly sessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly capabilityToken?: CapabilityToken;
}

export interface PiCustomToolPlan {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly parametersSource: "beeloop_tool_definition_input_schema";
  readonly executePath: "RuntimeToolExecutor.execute";
  readonly forwardsCapabilityToken: boolean;
  readonly returnsRedactedDetailsToModel: true;
  readonly implementationStatus: "contract_skeleton";
}

export function createPiCustomToolPlan(definition: ToolDefinition, _context: PiToolFactoryContext): PiCustomToolPlan {
  return {
    name: definition.name,
    label: definition.name,
    description: definition.description,
    parametersSource: "beeloop_tool_definition_input_schema",
    executePath: "RuntimeToolExecutor.execute",
    forwardsCapabilityToken: _context.capabilityToken !== undefined,
    returnsRedactedDetailsToModel: true,
    implementationStatus: "contract_skeleton"
  };
}

export function createPiCustomToolPlans(definitions: readonly ToolDefinition[], context: PiToolFactoryContext): readonly PiCustomToolPlan[] {
  return definitions.map((definition) => createPiCustomToolPlan(definition, context));
}
