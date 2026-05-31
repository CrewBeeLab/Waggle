# Waggle Runner

The runner is the per-run process intended to execute inside the sandbox Job/Pod. It is separated as an app because it has a different deployment artifact and security boundary than the Control Plane API.

Current implementation includes a local Control Plane poller for repository-backed RunnerWorker execution. After building, run `node apps/runner/dist/main.js` or `pnpm --dir apps/runner start` with `WAGGLE_CONTROL_PLANE_URL`, `WAGGLE_RUNNER_WORKER_ID`, and optional `WAGGLE_RUNNER_POOL_ID` to call `POST /waggle/v1/workers/:workerId/execute-next` and let the Control Plane claim and execute queued runs through the local runtime closure.

PI SDK execution remains behind the runtime adapter seam; the local poller keeps product credentials out of the runner and uses the Control Plane Tool Proxy path.
