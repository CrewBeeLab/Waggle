# BeeLoop Control Plane MVP Plan

This plan moves BeeLoop from contract skeletons toward a minimum runnable local Control Plane while preserving the v0.7 product positioning baseline.

## 1. Minimum runnable Control Plane

- Build a real Fastify application factory owned by `apps/control-plane`.
- Expose `GET /beeloop/v1/health` for process/readiness checks.
- Expose `GET /beeloop/v1/system/storage` for secret-free storage profile and capability reporting.
- Add `npm start` as the local launch path, backed by TypeScript build output.
- Keep ordinary-user UI out of the Control Plane process.

## 2. Session/Run repository service

- Add repository-backed services for `create/get AgentSession` and `create/get AgentRun`.
- Store harness metadata only: IDs, package refs, workspace/actor refs, status, timestamps, and input references.
- Keep Product Backend-owned business objects out of BeeLoop storage.
- Route services through the storage adapter repository contract, not direct driver APIs.

## 3. SQLite local profile integration

- Make local startup default to the SQLite `desktop-local` profile unless explicitly overridden.
- Connect and migrate SQLite during Control Plane startup.
- Preserve the single-writer queue boundary for local writes.
- Keep Renderer/Worker/Extension direct SQLite access out of scope.

## 4. Minimum runner-product-api / mock runtime vertical slice

- Add a safe mock runtime path for local end-to-end validation.
- Keep the mock runtime behind BeeLoop run orchestration and permission boundaries.
- Use `runner-product-api` as the first no-sandbox worker pool shape for product API style integrations.
- Do not execute real PI sessions in this milestone.

## 5. Tool Proxy + PermissionCompiler

- Compile `RunPermissionBoundary` from ProductIntegration, AgentPackage, ToolRegistry, user/workspace permissions, AgentSession, ExecutionEnvironment, SandboxProfile, RunRequest, and confirmation policy inputs.
- Route all runtime tool calls through Tool Proxy / RuntimeToolExecutor.
- Keep default deny and protected-tool checks fail-closed.
- Require product-owned confirmation for business writes.

## Current execution scope

This implementation pass executes items 1-3 only. Items 4-5 remain planned follow-ups.
