# Waggle Filesystem Design v0.1

Status: implemented P0 slice, 2026-06-25.

## Decision

Waggle follows the same first-principles filesystem model as local agent harnesses such as OpenCode: the process that reads or writes files must run in an environment that can directly access those files.

- Desktop Local uses a local Control Plane / Runner sidecar and binds the selected local directory as `process_local`.
- Docker and server deployments default to `managed_workspace`, created inside the runtime environment under `WAGGLE_WORKSPACE_PARENT/projects/{projectId}`.
- Docker access to a host directory is an advanced bind-mount path: mount the host directory into the container and use the container path as `rootRef` with placement `docker_bind_mount`.
- P0 does not implement a Host Filesystem Provider / remote filesystem bridge.

## Public model

Projects remain typeless. Do not add `project.kind`, `project.source.type`, or filesystem-derived Project types. Filesystem differences are represented by the Project `FileSystemBinding`:

- `driver: "process_local"` means the current Control Plane / Runner process can directly access `rootRef`.
- `driver: "managed_workspace"` means Waggle creates and owns the workspace under the configured workspace parent.
- Legacy input values `host_local` and `sandbox_virtual` are still accepted and normalized to `process_local` and `managed_workspace`.
- `placement` is diagnostic / UI context only: `desktop_local`, `docker_managed`, `server_managed`, or `docker_bind_mount`.

### Public Project-list summary

`PublicProjectView.workspaceSummary` is a bounded projection of the active `FileSystemBinding`, not a Project type and not a copy of the binding. Its `classification` is one of `local_folder`, `managed_workspace`, `product_workspace`, or `unavailable`.

- Direct Mode `process_local` bindings may expose only the intended user-facing `displayPath` (falling back to the effective `rootRef` when no explicit display path exists).
- Direct Mode managed bindings expose the managed classification and only an explicitly configured display path.
- Product Mode exposes `product_workspace` without any host, container, canonical, state, policy, or credential binding fields.
- Missing or disabled active bindings expose `unavailable`; metadata labels never fabricate a workspace summary.
- `GET /waggle/v1/projects` obtains active bindings in one repository read, so clients can render Project pickers without one filesystem request per Project.
- `GET /waggle/v1/projects/{projectId}/filesystem` remains the detailed verification and Developer diagnostics surface.

## Runtime defaults

- Desktop local explicit directory: `process_local + desktop_local`, `shellMode=ask`.
- Docker managed Project creation by name: `managed_workspace + docker_managed`, default root `${WAGGLE_WORKSPACE_PARENT}/projects/{projectId}/root`.
- Server single node: `managed_workspace + server_managed`, default parent `/var/lib/waggle/workspaces`.
- Docker Compose package sets `WAGGLE_WORKSPACE_PARENT=/waggle/workspaces` and persists it with the `waggle-workspaces` volume.

## Safety invariants

- Workspace file operations must go through Tool Proxy, RunPermissionBoundary, and Workspace Guard.
- Docker runtime rejects unmounted host-looking `process_local` paths such as Windows drive paths with `HOST_PATH_NOT_ACCESSIBLE_FROM_CONTAINER`.
- Workspace writes remain staged/diff/evidence oriented; shell is ask/deny by policy, never broadly allowed by default.
- `shell.exec` terminal state follows process semantics: spawn failure, invalid working directory, timeout, signal termination, and non-zero exit are failed ToolCalls; exit code zero is succeeded even when stderr is non-empty.
- Shell failures return bounded output plus stable `error` and user-safe `reason` fields. Spawn diagnostics may include a sanitized system code such as `ENOENT` or `EACCES`, but never environment values, credentials, or unrestricted process error text.
- A failed ToolCall is returned to the Agent loop as a tool error and does not by itself force the containing Run to fail. The Agent may handle the failure and complete the Run successfully.
