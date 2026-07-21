export type WaggleErrorCodeCategory = "request" | "auth" | "permission" | "not_found" | "conflict" | "rate_limit" | "runtime" | "protocol";

export interface WaggleErrorCodeDefinition {
  readonly code: string;
  readonly category: WaggleErrorCodeCategory;
  readonly retryable: boolean;
  readonly description: string;
}

export const waggleErrorCodeRegistry = [
  { code: "invalid_request", category: "request", retryable: false, description: "Request body, query, or route parameter failed protocol validation." },
  { code: "invalid_attention_request", category: "request", retryable: false, description: "Task attention feed query failed validation." },
  { code: "attention_cursor_invalid", category: "request", retryable: false, description: "Task attention feed cursor is malformed or unsupported." },
  { code: "attention_cursor_expired", category: "protocol", retryable: false, description: "Task attention feed cursor is older than the retained source-event history." },
  { code: "invalid_active_task_request", category: "request", retryable: false, description: "Active task snapshot query failed validation." },
  { code: "active_task_cursor_invalid", category: "request", retryable: false, description: "Active task snapshot cursor is malformed or unsupported." },
  { code: "invalid_artifact_request", category: "request", retryable: false, description: "Artifact list or content query failed validation." },
  { code: "artifact_cursor_invalid", category: "request", retryable: false, description: "Artifact list cursor is malformed or does not belong to this Project and caller narrowing scope." },
  { code: "artifact_range_not_satisfiable", category: "request", retryable: false, description: "Requested artifact byte offset is outside the immutable artifact content." },
  { code: "invalid_run_request", category: "request", retryable: false, description: "RunRequest failed validation or attempted to supply server-owned execution fields." },
  { code: "invalid_confirmation_request", category: "request", retryable: false, description: "ConfirmationResult failed validation." },
  { code: "invalid_tool_validation_request", category: "request", retryable: false, description: "ToolDefinition validation request failed validation." },
  { code: "invalid_tool_permission_explain_request", category: "request", retryable: false, description: "Permission explain request failed validation." },
  { code: "invalid_provider_bundle_request", category: "request", retryable: false, description: "ProviderBundle request body failed protocol validation." },
  { code: "invalid_provider_bundle", category: "request", retryable: false, description: "ProviderBundle failed governance or schema validation." },
  { code: "invalid_provider_installation_request", category: "request", retryable: false, description: "ProviderInstallation request body failed protocol validation." },
  { code: "invalid_provider_availability_request", category: "request", retryable: false, description: "ProviderAvailability request body failed protocol validation." },
  { code: "invalid_provider_availability_patch_request", category: "request", retryable: false, description: "ProviderAvailability patch body failed protocol validation." },
  { code: "provider_request_undeclared_capability", category: "permission", retryable: false, description: "RunProviderRequest attempted to enable an undeclared provider capability." },
  { code: "provider_required_capability_missing", category: "permission", retryable: false, description: "Required provider capability could not be resolved for the run." },
  { code: "unauthenticated", category: "auth", retryable: false, description: "Caller authentication is missing or invalid." },
  { code: "permission_denied", category: "permission", retryable: false, description: "Request or tool call is outside the caller or RunPermissionBoundary authority." },
  { code: "denied", category: "permission", retryable: false, description: "Project file access was denied by actor, binding, path, or Workspace policy." },
  { code: "secret_redacted", category: "permission", retryable: false, description: "Requested Project file content is protected by the Workspace secret policy." },
  { code: "run_permission_boundary_not_found", category: "not_found", retryable: false, description: "RunPermissionBoundary public view was not found for the run." },
  { code: "boundary_expired", category: "permission", retryable: false, description: "RunPermissionBoundary expired before the requested operation." },
  { code: "session_not_found", category: "not_found", retryable: false, description: "AgentSession was not found." },
  { code: "session_archived", category: "conflict", retryable: false, description: "Archived sessions cannot accept new runs." },
  { code: "run_not_found", category: "not_found", retryable: false, description: "AgentRun was not found." },
  { code: "agent_package_not_found", category: "not_found", retryable: false, description: "AgentPackage was not found." },
  { code: "tool_not_found", category: "not_found", retryable: false, description: "ToolDefinition was not found." },
  { code: "schema_not_found", category: "not_found", retryable: false, description: "Requested protocol JSON Schema was not found." },
  { code: "not_found", category: "not_found", retryable: false, description: "Requested governed Project file or directory was not found." },
  { code: "artifact_not_found", category: "not_found", retryable: false, description: "Artifact evidence was not found in the requested Project." },
  { code: "artifact_gone", category: "not_found", retryable: false, description: "Artifact content is no longer available or its Project has been archived." },
  { code: "provider_bundle_not_found", category: "not_found", retryable: false, description: "ProviderBundle registry record was not found." },
  { code: "provider_installation_not_found", category: "not_found", retryable: false, description: "ProviderInstallation record was not found." },
  { code: "provider_availability_not_found", category: "not_found", retryable: false, description: "ProviderAvailability record was not found." },
  { code: "run_provider_surface_not_found", category: "not_found", retryable: false, description: "RunProviderSurface was not found for the run." },
  { code: "idempotency_conflict", category: "conflict", retryable: true, description: "Idempotency key was reused with a different request body." },
  { code: "artifact_content_changed", category: "conflict", retryable: false, description: "Artifact bytes no longer match the immutable content hash recorded at creation." },
  { code: "agent_package_version_mismatch", category: "conflict", retryable: false, description: "Requested package version does not match registered package metadata." },
  { code: "agent_package_mismatch", category: "conflict", retryable: false, description: "Requested AgentPackage does not match the session-bound AgentPackage." },
  { code: "agent_not_found", category: "conflict", retryable: false, description: "Requested root agent was not found in the resolved AgentPackage." },
  { code: "agent_not_runnable", category: "conflict", retryable: false, description: "Requested root agent cannot be launched directly from a run request." },
  { code: "provider_bundle_already_exists", category: "conflict", retryable: false, description: "ProviderBundle registry record already exists." },
  { code: "provider_installation_not_active", category: "conflict", retryable: false, description: "ProviderInstallation must be active before ProviderAvailability can be activated." },
  { code: "product_integration_disabled", category: "conflict", retryable: false, description: "ProductIntegration is disabled for new runs." },
  { code: "run_already_terminal", category: "conflict", retryable: false, description: "Mutation was requested for a terminal run." },
  { code: "rate_limited", category: "rate_limit", retryable: true, description: "Caller or tool exceeded a configured rate limit." },
  { code: "tool_idempotency_key_required", category: "request", retryable: false, description: "A write, destructive, or system tool call is missing idempotency metadata." },
  { code: "tool_idempotency_conflict", category: "conflict", retryable: false, description: "Tool idempotency key was reused with a different comparable request." },
  { code: "tool_input_schema_invalid", category: "request", retryable: false, description: "Tool input failed JSON Schema validation." },
  { code: "tool_output_schema_invalid", category: "runtime", retryable: false, description: "Tool provider output failed JSON Schema validation." },
  { code: "tool_provider_unavailable", category: "runtime", retryable: true, description: "Product Tool Provider could not be reached or timed out." },
  { code: "unavailable", category: "runtime", retryable: true, description: "Governed Project filesystem or requested preview is currently unavailable." },
  { code: "artifact_content_too_large", category: "request", retryable: false, description: "Requested artifact content chunk exceeds the public API byte bound." },
  { code: "artifact_preview_unsupported", category: "request", retryable: false, description: "Artifact media type is download-only and cannot use the safe-text preview contract." },
  { code: "protocol_drift_detected", category: "protocol", retryable: false, description: "Protocol, OpenAPI, server, SDK, or fixtures drifted from the shared contract." }
] as const satisfies readonly WaggleErrorCodeDefinition[];

export type WaggleErrorCode = typeof waggleErrorCodeRegistry[number]["code"];
