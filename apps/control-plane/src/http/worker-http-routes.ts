import { RunExecutionError } from "@crewbeelab/waggle-core";
import type { FastifyInstance, FastifyReply } from "fastify";
import { parseExecuteRunBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";
import { publicAgentRunView } from "./public-agent-run-view.js";

interface RegisterWorkerHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface WorkerParams {
  readonly workerId: string;
}

export function registerWorkerHttpRoutes({ app, services }: RegisterWorkerHttpRoutesInput): void {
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
