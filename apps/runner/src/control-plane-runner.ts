import { setTimeout as delay } from "node:timers/promises";

export interface ControlPlaneRunnerConfig {
  readonly controlPlaneBaseUrl: string;
  readonly workerId: string;
  readonly poolId?: string;
  readonly pollIntervalMs: number;
  readonly failureBackoffMs: number;
  readonly requestTimeoutMs: number;
  readonly maxPolls?: number;
  readonly maxConsecutiveFailures: number;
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
  readonly status: WorkerExecuteNextResponse["status"] | "failure";
  readonly workerId: string;
  readonly poolId?: string;
  readonly errorCode?: RunnerControlPlaneError["code"];
  readonly message?: string;
}

export interface ControlPlaneRunnerResult {
  readonly workerId: string;
  readonly poolId?: string;
  readonly polls: number;
  readonly executed: number;
  readonly idle: number;
  readonly failures: number;
  readonly stopReason: "max_polls" | "idle" | "aborted";
  readonly events: readonly ControlPlaneRunnerPollEvent[];
}

export interface RunControlPlaneRunnerOptions {
  readonly config?: Partial<ControlPlaneRunnerConfig>;
  readonly env?: NodeJS.ProcessEnv;
  readonly fetch?: typeof fetch;
  readonly signal?: AbortSignal;
  readonly onEvent?: (event: ControlPlaneRunnerPollEvent) => void;
}

export class RunnerControlPlaneError extends Error {
  constructor(readonly code: "control_plane_http_error" | "control_plane_timeout" | "invalid_control_plane_response" | "runner_aborted" | "runner_config_invalid", message: string, readonly status?: number) {
    super(message);
    this.name = "RunnerControlPlaneError";
  }
}

export function createControlPlaneRunnerConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<ControlPlaneRunnerConfig> = {}): ControlPlaneRunnerConfig {
  const controlPlaneBaseUrl = overrides.controlPlaneBaseUrl ?? readEnvString(env, "WAGGLE_CONTROL_PLANE_URL") ?? "http://127.0.0.1:3000";
  const workerId = overrides.workerId ?? readEnvString(env, "WAGGLE_RUNNER_WORKER_ID") ?? "local_runner_worker";
  const poolId = overrides.poolId ?? readEnvString(env, "WAGGLE_RUNNER_POOL_ID") ?? "runner-product-api";
  const pollIntervalMs = overrides.pollIntervalMs ?? readEnvInteger(env, "WAGGLE_RUNNER_POLL_INTERVAL_MS") ?? 1_000;
  const failureBackoffMs = overrides.failureBackoffMs ?? readEnvInteger(env, "WAGGLE_RUNNER_FAILURE_BACKOFF_MS") ?? 1_000;
  const requestTimeoutMs = overrides.requestTimeoutMs ?? readEnvInteger(env, "WAGGLE_RUNNER_REQUEST_TIMEOUT_MS") ?? 30_000;
  const maxPolls = overrides.maxPolls ?? readEnvInteger(env, "WAGGLE_RUNNER_MAX_POLLS");
  const maxConsecutiveFailures = overrides.maxConsecutiveFailures ?? readEnvInteger(env, "WAGGLE_RUNNER_MAX_CONSECUTIVE_FAILURES") ?? 0;
  const stopWhenIdle = overrides.stopWhenIdle ?? readEnvBoolean(env, "WAGGLE_RUNNER_STOP_WHEN_IDLE") ?? false;

  if (pollIntervalMs < 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_POLL_INTERVAL_MS must be greater than or equal to zero");
  }
  if (failureBackoffMs < 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_FAILURE_BACKOFF_MS must be greater than or equal to zero");
  }
  if (requestTimeoutMs <= 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_REQUEST_TIMEOUT_MS must be greater than zero");
  }
  if (maxPolls !== undefined && maxPolls <= 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_MAX_POLLS must be greater than zero when provided");
  }
  if (maxConsecutiveFailures < 0) {
    throw new RunnerControlPlaneError("runner_config_invalid", "WAGGLE_RUNNER_MAX_CONSECUTIVE_FAILURES must be greater than or equal to zero");
  }
  return {
    controlPlaneBaseUrl,
    workerId,
    poolId,
    pollIntervalMs,
    failureBackoffMs,
    requestTimeoutMs,
    ...(maxPolls === undefined ? {} : { maxPolls }),
    maxConsecutiveFailures,
    stopWhenIdle
  };
}

export async function runControlPlaneRunner(options: RunControlPlaneRunnerOptions = {}): Promise<ControlPlaneRunnerResult> {
  const config = createControlPlaneRunnerConfig(options.env, options.config);
  const fetchImpl = options.fetch ?? fetch;
  const events: ControlPlaneRunnerPollEvent[] = [];
  let executed = 0;
  let idle = 0;
  let failures = 0;
  let consecutiveFailures = 0;
  let poll = 0;
  let stopReason: ControlPlaneRunnerResult["stopReason"] = "max_polls";

  while (config.maxPolls === undefined || poll < config.maxPolls) {
    if (options.signal?.aborted === true) {
      stopReason = "aborted";
      break;
    }
    poll += 1;
    let response: WorkerExecuteNextResponse;
    try {
      response = await executeNextRun({ config, fetch: fetchImpl, ...(options.signal === undefined ? {} : { signal: options.signal }) });
      consecutiveFailures = 0;
    } catch (error) {
      if (error instanceof RunnerControlPlaneError && error.code === "runner_aborted") {
        stopReason = "aborted";
        break;
      }
      failures += 1;
      consecutiveFailures += 1;
      const failure = error instanceof RunnerControlPlaneError ? error : new RunnerControlPlaneError("control_plane_http_error", error instanceof Error ? error.message : String(error));
      const event: ControlPlaneRunnerPollEvent = {
        poll,
        status: "failure",
        workerId: config.workerId,
        ...(config.poolId === undefined ? {} : { poolId: config.poolId }),
        errorCode: failure.code,
        message: failure.message
      };
      events.push(event);
      options.onEvent?.(event);
      if (consecutiveFailures > config.maxConsecutiveFailures) {
        throw failure;
      }
      await delayWithAbort(config.failureBackoffMs, options.signal);
      continue;
    }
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
      stopReason = "idle";
      break;
    }
    if (config.maxPolls === undefined || poll < config.maxPolls) {
      await delayWithAbort(config.pollIntervalMs, options.signal);
    }
  }

  return {
    workerId: config.workerId,
    ...(config.poolId === undefined ? {} : { poolId: config.poolId }),
    polls: poll,
    executed,
    idle,
    failures,
    stopReason,
    events
  };
}

async function executeNextRun({ config, fetch, signal }: { readonly config: ControlPlaneRunnerConfig; readonly fetch: typeof globalThis.fetch; readonly signal?: AbortSignal }): Promise<WorkerExecuteNextResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort();
  signal?.addEventListener("abort", abortFromCaller, { once: true });
  const timeout = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, config.requestTimeoutMs);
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
        if (!timedOut && signal?.aborted === true) {
          throw new RunnerControlPlaneError("runner_aborted", "Control Plane runner stopped by AbortSignal");
        }
        throw new RunnerControlPlaneError("control_plane_timeout", `Control Plane execute-next timed out after ${config.requestTimeoutMs}ms`);
      }
      throw error;
    }
  } finally {
    signal?.removeEventListener("abort", abortFromCaller);
    globalThis.clearTimeout(timeout);
  }
}

async function delayWithAbort(milliseconds: number, signal: AbortSignal | undefined): Promise<void> {
  if (milliseconds <= 0) return;
  try {
    await delay(milliseconds, undefined, signal === undefined ? undefined : { signal });
  } catch (error) {
    if (signal?.aborted === true) return;
    throw error;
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
