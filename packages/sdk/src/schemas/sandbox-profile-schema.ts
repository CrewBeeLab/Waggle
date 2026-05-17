import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const sandboxProfileSchemaDescriptor = createSdkSchemaDescriptor("SandboxProfile", "beeloop.sdk.SandboxProfile.v0.5");

export const sandboxProfileJsonSchema = {
  $id: sandboxProfileSchemaDescriptor.id,
  type: "object",
  required: ["id", "scope", "backend", "filesystem", "network", "shell", "mounts", "secrets", "lifecycle"],
  properties: {
    id: { type: "string" },
    scope: { enum: ["none", "tool", "run", "session", "workspace", "environment"] },
    backend: { enum: ["none", "process", "docker", "kubernetes", "ssh", "native_harness"] },
    filesystem: { enum: ["none", "ro", "rw", "workspace_rw"] },
    network: { enum: ["none", "product_only", "allowlist", "full"] },
    shell: { enum: ["deny", "ask", "allow"] },
    mounts: { type: "array" },
    secrets: { enum: ["none", "proxy_only"] },
    lifecycle: { enum: ["ephemeral", "session", "workspace"] }
  }
} satisfies JsonSchema;
