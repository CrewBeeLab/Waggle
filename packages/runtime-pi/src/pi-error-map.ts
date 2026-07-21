import { classifyModelRuntimeFailure } from "@crewbeelab/waggle-core";
import type { ModelRuntimeFailure } from "@crewbeelab/waggle-protocol";

export type PiRuntimeErrorCode = "pi_session_failed" | "pi_session_cancelled" | "pi_tool_failed" | "pi_unknown_error";

export interface PiRuntimeErrorSummary {
  readonly code: PiRuntimeErrorCode;
  readonly message: string;
  readonly safeForUser: false;
}

export function classifyPiModelRuntimeFailure(error: unknown): ModelRuntimeFailure {
  return classifyModelRuntimeFailure(error);
}

export function normalizePiError(error: unknown): PiRuntimeErrorSummary {
  if (error instanceof Error) {
    return {
      code: error.name === "AbortError" ? "pi_session_cancelled" : "pi_session_failed",
      message: classifyModelRuntimeFailure(error).message,
      safeForUser: false
    };
  }

  return {
    code: "pi_unknown_error",
    message: "Unknown PI runtime error",
    safeForUser: false
  };
}
