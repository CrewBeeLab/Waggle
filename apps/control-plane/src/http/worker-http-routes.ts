import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RunExecutionError, runnerWorkerPoolPlan, runnerWorkerSchedulingDimensions, runtimeAdapterContractPlan, runtimeAdapterExecutionContract, runtimeAdapterRegistrations, sandboxSecurityDefaults } from "@crewbeelab/waggle-core";
import type { RunnerWorkerPoolManifest, SandboxProfile } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ControlPlaneConfig } from "../config.js";
import { parseExecuteRunBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";
import { publicAgentRunView } from "./public-agent-run-view.js";

interface RegisterWorkerHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly config: ControlPlaneConfig;
  readonly services: ControlPlaneServices;
}

interface WorkerParams {
  readonly workerId: string;
}

interface WorkerPoolParams {
  readonly poolId: string;
}

interface RuntimeAdapterParams {
  readonly adapterId: string;
}

interface WorkerPoolsFixture {
  readonly kind: "WaggleRunnerWorkerPools";
  readonly pools: readonly RunnerWorkerPoolManifest[];
}

interface SandboxProfilesFixture {
  readonly kind: "WaggleSandboxProfiles";
  readonly profiles: readonly SandboxProfile[];
}

export function registerWorkerHttpRoutes({ app, config, services }: RegisterWorkerHttpRoutesInput): void {
  app.get("/waggle/v1/worker-pools", async () => {
    const pools = readWorkerPools(config);
    const heartbeats = await services.storage.repositories.workerHeartbeats.list();
    const leases = await services.storage.repositories.workerLeases.list();
    return {
      pools: pools.map((pool) => ({
        ...pool,
        observedWorkers: heartbeats.filter((heartbeat) => heartbeat.poolId === pool.poolId).length,
        activeLeases: leases.filter((lease) => lease.poolId === pool.poolId && lease.status === "active").length
      })),
      schedulingDimensions: runnerWorkerSchedulingDimensions,
      plan: runnerWorkerPoolPlan
    };
  });

  app.get<{ Params: WorkerPoolParams }>("/waggle/v1/worker-pools/:poolId", async (request, reply) => {
    const pool = readWorkerPools(config).find((candidate) => candidate.poolId === request.params.poolId);
    if (pool === undefined) {
      return reply.code(404).send({ error: "worker_pool_not_found", poolId: request.params.poolId });
    }
    const heartbeats = (await services.storage.repositories.workerHeartbeats.list()).filter((heartbeat) => heartbeat.poolId === pool.poolId);
    const leases = (await services.storage.repositories.workerLeases.list()).filter((lease) => lease.poolId === pool.poolId);
    return { pool, workers: heartbeats, leases };
  });

  app.get("/waggle/v1/workers", async () => ({
    workers: await services.storage.repositories.workerHeartbeats.list(),
    leases: await services.storage.repositories.workerLeases.list()
  }));

  app.get<{ Params: WorkerParams }>("/waggle/v1/workers/:workerId", async (request, reply) => {
    const heartbeat = await services.storage.repositories.workerHeartbeats.get(`heartbeat_${request.params.workerId}`);
    const leases = (await services.storage.repositories.workerLeases.list()).filter((lease) => lease.workerId === request.params.workerId);
    if (heartbeat === undefined && leases.length === 0) {
      return reply.code(404).send({ error: "worker_not_found", workerId: request.params.workerId });
    }
    return { workerId: request.params.workerId, heartbeat, leases };
  });

  app.post<{ Params: WorkerParams }>("/waggle/v1/workers/:workerId/execute-next", async (request, reply) => {
    const body = parseExecuteRunBody(request.body);
    try {
      const result = await services.runExecutions.executeNext({ workerId: request.params.workerId, ...(body.poolId === undefined ? {} : { poolId: body.poolId }) });
      if (result === undefined) {
        return { status: "idle", workerId: request.params.workerId, poolId: body.poolId ?? "local-product-api" };
      }
      return { status: "executed", workerId: request.params.workerId, result: { ...result, run: publicAgentRunView(result.run) } };
    } catch (error) {
      return sendWorkerExecutionError(error, reply);
    }
  });

  app.get("/waggle/v1/runtime-adapters", async () => createRuntimeAdaptersResponse(config));
  app.get("/waggle/v1/dev/runtime-adapters", async () => createRuntimeAdaptersResponse(config));

  app.get<{ Params: RuntimeAdapterParams }>("/waggle/v1/runtime-adapters/:adapterId/health", async (request, reply) => {
    const registration = runtimeAdapterRegistrations.find((candidate) => candidate.id === request.params.adapterId);
    if (registration === undefined) {
      return reply.code(404).send({ error: "runtime_adapter_not_found", adapterId: request.params.adapterId });
    }
    const executable = registration.id === "pi-core";
    return {
      adapterId: registration.id,
      healthy: executable,
      status: executable ? "ready" : "registered_not_executable",
      runtimePackage: registration.runtimePackage,
      checks: [
        { name: "registered", passed: true },
        { name: "tool_proxy_boundary", passed: runtimeAdapterExecutionContract.runtimeAdapterDirectProductApiAccess === false },
        { name: "executable_local_loop", passed: executable }
      ]
    };
  });

  app.get("/waggle/v1/sandbox-profiles", async () => ({
    profiles: readSandboxProfiles(config),
    defaults: sandboxSecurityDefaults,
    source: config.contractFiles.sandboxProfiles
  }));
}

function sendWorkerExecutionError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof RunExecutionError) {
    if (error.code === "run_not_schedulable") {
      return reply.code(409).send({ error: error.code, runId: error.runId, message: error.message });
    }
    return reply.code(404).send({ error: error.code, runId: error.runId, message: error.message });
  }
  throw error;
}

function createRuntimeAdaptersResponse(config: ControlPlaneConfig): unknown {
  return {
    adapters: runtimeAdapterRegistrations.map((registration) => ({
      ...registration,
      defaultForControlPlane: registration.id === "pi-core" && config.runtime.defaultAdapter === "pi",
      healthy: registration.id === "pi-core"
    })),
    contract: runtimeAdapterContractPlan,
    executionContract: runtimeAdapterExecutionContract,
    defaultAdapter: config.runtime.defaultAdapter
  };
}

function readWorkerPools(config: ControlPlaneConfig): readonly RunnerWorkerPoolManifest[] {
  return readContractJsonFile<WorkerPoolsFixture>(config.contractFiles.workerPools).pools;
}

function readSandboxProfiles(config: ControlPlaneConfig): readonly SandboxProfile[] {
  return readContractJsonFile<SandboxProfilesFixture>(config.contractFiles.sandboxProfiles).profiles;
}

function readContractJsonFile<T>(relativePath: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), relativePath), "utf8")) as T;
}
