import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";
import type { JsonObject, RunPermissionBoundary, RuntimeToolCallResult, ToolDefinition } from "@crewbeelab/beeloop-sdk";
import { createPiCustomToolPlan, type PiCustomToolPlan, type PiToolFactoryContext } from "./pi-tool-factory.js";

export interface PiToolBridgeImportedTypes {
  readonly agentTool: AgentTool;
  readonly agentToolResult: AgentToolResult<unknown>;
}

export interface PiToolBridgePlan {
  readonly bridge: "beeloop_tool_proxy";
  readonly intercepts: "all_pi_tool_calls";
  readonly forwardsRunPermissionBoundary: true;
  readonly builtinTools: "disabled";
  readonly arbitraryToolExecution: "denied";
  readonly implementationStatus: "contract_skeleton";
}

export const piToolBridgePlan: PiToolBridgePlan = {
  bridge: "beeloop_tool_proxy",
  intercepts: "all_pi_tool_calls",
  forwardsRunPermissionBoundary: true,
  builtinTools: "disabled",
  arbitraryToolExecution: "denied",
  implementationStatus: "contract_skeleton"
};

export const piToolBridgeDecisionPoints = [
  "normalize PI tool call",
  "attach run-scoped RunPermissionBoundary",
  "run beforeToolCall early reject and trace preflight",
  "send request to BeeLoop Tool Proxy",
  "wait for authoritative RuntimeToolExecutor allow/ask/deny/error result",
  "return redacted result or denial event to PI"
] as const;

export interface PiAgentToolPlan {
  readonly toolType: "AgentTool";
  readonly name: string;
  readonly description: string;
  readonly parametersSource: "beeloop_tool_definition_input_schema";
  readonly executionMode: "sequential" | "parallel";
  readonly preflightHook: "beforeToolCall";
  readonly postprocessHook: "afterToolCall";
  readonly executePath: "RuntimeToolExecutor.execute";
  readonly authoritativeToolBoundary: "RuntimeToolExecutor";
  readonly forwardsRunPermissionBoundary: true;
  readonly runId: string;
  readonly implementationStatus: "contract_skeleton";
}

export interface PiToolResultShapePlan {
  readonly content: readonly { readonly type: "text"; readonly text: string }[];
  readonly details: JsonObject;
  readonly isError: boolean;
  readonly terminate?: boolean;
}

export function toPiAgentTool(definition: ToolDefinition, runPermissionBoundary: RunPermissionBoundary): PiAgentToolPlan {
  return {
    toolType: "AgentTool",
    name: definition.name,
    description: definition.description,
    parametersSource: "beeloop_tool_definition_input_schema",
    executionMode: definition.riskLevel === "low" ? "parallel" : "sequential",
    preflightHook: "beforeToolCall",
    postprocessHook: "afterToolCall",
    executePath: "RuntimeToolExecutor.execute",
    authoritativeToolBoundary: "RuntimeToolExecutor",
    forwardsRunPermissionBoundary: true,
    runId: runPermissionBoundary.runId,
    implementationStatus: "contract_skeleton"
  };
}

export function toPiCodingTool(definition: ToolDefinition, context: PiToolFactoryContext): PiCustomToolPlan {
  return createPiCustomToolPlan(definition, context);
}

export function toPiCoreToolResult(result: RuntimeToolCallResult): PiToolResultShapePlan {
  const isError = result.status === "deny" || result.status === "error";
  const plan: PiToolResultShapePlan = {
    content: [
      {
        type: "text",
        text: result.userVisibleText ?? result.llmSummary
      }
    ],
    details: {
      status: result.status,
      auditRef: result.auditRef,
      traceRef: result.traceRef,
      redactedDetails: result.redactedDetails
    },
    isError
  };

  return result.terminateTurn === undefined ? plan : { ...plan, terminate: result.terminateTurn };
}
