import { setTimeout as delay } from "node:timers/promises";

export interface ControlPlaneRunnerConfig {
  readonly controlPlaneBaseUrl: string;
  readonly workerId: string;
  readonly poolId?: string;
  readonly pollIntervalMs: number;
  readonly requestTimeoutMs: number;
  readonly maxPolls?: number;
  readonly stopWhenIdle: boolean;
}

export interface WorkerExecuteNextResponse {
  readonly status: "executed" | "idle";
  readonly workerId: string;
  readonly poolId?: string;
  readonly result?: unknown;
}

export interface ControlPlaneRunnerPollEvent {
  readonly poll: number;
  readonly status: WorkerExecuteNextResponse["status"];
  readonly workerId: string;
  readonly poolId?: string;
}

export interface ControlPlaneRunnerResult {
  readonly workerId: string;
  readonly poolId?: string;
  readonly polls: number;
  readonly executed: number;
  readonly idle: number;
  readonly events: readonly ControlPlaneRunnerPollEvent[];
}

export interface RunControlPlaneRunnerOptions {
  readonly config?: Partial<ControlPlaneRunnerConfig>;
  readonly env?: NodeJS.ProcessEnv;
  readonly fetch?: typeof fetch;
  readonly onEvent?: (event: ControlPlaneRunnerPollEvent) => void;
}

export class RunnerControlPlaneError extends Error {
  constructor(readonly code: "control_plane_http_error" | "control_plane_timeout" | "invalid_control_plane_response" | "runner_config_invalid", message: string, readonly status?: number) {
    super(message);
    this.name = "RunnerControlPlaneError";
  }
}

export function createControlPlaneRunnerConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<ControlPlaneRunnerConfig> = {}): ControlPlaneRunnerConfig {
  const controlPlaneBaseUrl = overrides.controlPlaneBaseUrl ?? readEnvString(env, "WAGGLE_CONTROL_PLANE_URL") ?? "http://127.0.0.1:3000";
  const workerId = overrides.workerId ?? readEnvString(env, "WAGGLE_RUNNER_WORKER_ID") ?? "local_runner_worker";
  const poolId = overrides.poolId ?? readEnvString(env, "WAGGLE_RUNNER_POOL_ID") ?? "runner-product-api";
  const pollIntervalMs = overrides.pollIntervalMs ?? readEnvInteger(env, "WAGGLE_RUNNER_POLL_INTERVAL_MS") ?? 1_000;
  const requestTimeoutMs = overrides.requestTimeoutMs ?? readEnvInteger(env, "WAGGLE_RUNNER_REQUEST_TIMEOUT_MS") ?? 30_000;
  const maxPolls = overrides.maxPolls ?? readEnvInteger(env, "WAGGLE_RUNNER_MAX_POLLS");
  const stopWhenIdle = overrides.stopWhenIdle ?? readEnvBoolean(env, "WAGGLE_RUNNER_STOP_WHEN_IDLE") ?? false;

  if (pollIntervalMs < 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_POLL_INTERVAL_MS must be greater than or equal to zero");
  }
  if (requestTimeoutMs <= 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_REQUEST_TIMEOUT_MS must be greater than zero");
  }
  if (maxPolls !== undefined && maxPolls <= 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_MAX_POLLS must be greater than zero when provided");
  }
  return {
    controlPlaneBaseUrl,
    workerId,
    poolId,
    pollIntervalMs,
    requestTimeoutMs,
    ...(maxPolls === undefined ? {} : { maxPolls }),
    stopWhenIdle
  };
}

export async function runControlPlaneRunner(options: RunControlPlaneRunnerOptions = {}): Promise<ControlPlaneRunnerResult> {
  const config = createControlPlaneRunnerConfig(options.env, options.config);
  const fetchImpl = options.fetch ?? fetch;
  const events: ControlPlaneRunnerPollEvent[] = [];
  let executed = 0;
  let idle = 0;
  let poll = 0;

  while (config.maxPolls === undefined || poll < config.maxPolls) {
    poll += 1;
    const response = await executeNextRun({ config, fetch: fetchImpl });
    if (response.status === "executed") {
      executed += 1;
    } else {
      idle += 1;
    }
    const event: ControlPlaneRunnerPollEvent = {
      poll,
      status: response.status,
      workerId: response.workerId,
      ...(response.poolId === undefined ? {} : { poolId: response.poolId })
    };
    events.push(event);
    options.onEvent?.(event);
    if (response.status === "idle" && config.stopWhenIdle) {
      break;
    }
    if (config.maxPolls === undefined || poll < config.maxPolls) {
      await delay(config.pollIntervalMs);
    }
  }

  return {
    workerId: config.workerId,
    ...(config.poolId === undefined ? {} : { poolId: config.poolId }),
    polls: poll,
    executed,
    idle,
    events
  };
}

async function executeNextRun({ config, fetch }: { readonly config: ControlPlaneRunnerConfig; readonly fetch: typeof globalThis.fetch }): Promise<WorkerExecuteNextResponse> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), config.requestTimeoutMs);
  try {
    const url = new URL(`/waggle/v1/workers/${encodeURIComponent(config.workerId)}/execute-next`, config.controlPlaneBaseUrl);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ poolId: config.poolId }),
        signal: controller.signal
      });
      if (!response.ok) {
        throw new RunnerControlPlaneError("control_plane_http_error", `Control Plane execute-next failed with HTTP ${response.status}`, response.status);
      }
      return parseExecuteNextResponse(await response.json());
    } catch (error) {
      if (controller.signal.aborted) {
        throw new RunnerControlPlaneError("control_plane_timeout", `Control Plane execute-next timed out after ${config.requestTimeoutMs}ms`);
      }
      throw error;
    }
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

function parseExecuteNextResponse(value: unknown): WorkerExecuteNextResponse {
  if (!isRecord(value)) {
    throw new RunnerControlPlaneError("invalid_control_plane_response", "Control Plane execute-next response must be an object");
  }
  const status = value.status;
  const workerId = value.workerId;
  const poolId = value.poolId;
  if ((status !== "executed" && status !== "idle") || typeof workerId !== "string") {
    throw new RunnerControlPlaneError("invalid_control_plane_response", "Control Plane execute-next response must include status and workerId");
  }
  return {
    status,
    workerId,
    ...(typeof poolId === "string" ? { poolId } : {}),
    ...("result" in value ? { result: value.result } : {})
  };
}

function readEnvString(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  return value === undefined || value.length === 0 ? undefined : value;
}

function readEnvInteger(env: NodeJS.ProcessEnv, key: string): number | undefined {
  const value = readEnvString(env, key);
  if (value === undefined) {
    return undefined;
  }
  if (!/^-?\d+$/.test(value)) {
    throw new RunnerControlPlaneError("runner_config_invalid", `${key} must be an integer`);
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function readEnvBoolean(env: NodeJS.ProcessEnv, key: string): boolean | undefined {
  const value = readEnvString(env, key);
  if (value === undefined) {
    return undefined;
  }
  if (value === "1" || value.toLowerCase() === "true") {
    return true;
  }
  if (value === "0" || value.toLowerCase() === "false") {
    return false;
  }
  throw new RunnerControlPlaneError("runner_config_invalid", `${key} must be true, false, 1, or 0`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
