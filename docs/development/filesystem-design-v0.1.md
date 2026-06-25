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

## Runtime defaults

- Desktop local explicit directory: `process_local + desktop_local`, `shellMode=ask`.
- Docker managed Project creation by name: `managed_workspace + docker_managed`, default root `${WAGGLE_WORKSPACE_PARENT}/projects/{projectId}/root`.
- Server single node: `managed_workspace + server_managed`, default parent `/var/lib/waggle/workspaces`.
- Docker Compose package sets `WAGGLE_WORKSPACE_PARENT=/waggle/workspaces` and persists it with the `waggle-workspaces` volume.

## Safety invariants

- Workspace file operations must go through Tool Proxy, RunPermissionBoundary, and Workspace Guard.
- Docker runtime rejects unmounted host-looking `process_local` paths such as Windows drive paths with `HOST_PATH_NOT_ACCESSIBLE_FROM_CONTAINER`.
- Workspace writes remain staged/diff/evidence oriented; shell is ask/deny by policy, never broadly allowed by default.
