import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const sandboxProfileSchemaDescriptor = createSdkSchemaDescriptor("SandboxProfile", "waggle.sdk.SandboxProfile");

export const sandboxProfileJsonSchema = {
  $id: sandboxProfileSchemaDescriptor.id,
  type: "object",
  required: ["id", "scope", "backend", "filesystem", "network", "shell", "mounts", "secrets", "lifecycle"],
  properties: {
    id: { type: "string" },
    scope: { enum: ["none", "tool", "run", "session", "workspace", "environment"] },
    backend: { enum: ["none", "process", "git_worktree", "docker", "kubernetes", "ssh", "native_harness"] },
    filesystem: { enum: ["none", "ro", "staged", "rw", "workspace_rw"] },
    network: { enum: ["none", "product_only", "allowlist", "full"] },
    shell: { enum: ["deny", "ask", "allow"] },
    mounts: { type: "array" },
    secrets: { enum: ["none", "proxy_only"] },
    lifecycle: { enum: ["ephemeral", "session", "workspace"] }
  }
} satisfies JsonSchema;
