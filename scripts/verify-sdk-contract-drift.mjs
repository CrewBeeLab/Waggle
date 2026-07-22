import { createHash } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const requiredSchemaTypeNames = [
  "ProductIntegrationManifest",
  "AgentPackageManifest",
  "ToolDefinition",
  "RunRequest",
  "AgentRunRecord",
  "RunPermissionBoundary",
  "RunEvent",
  "RunTraceEvent",
  "BusinessEffectProposal",
  "ConfirmationResult",
  "ProjectArtifactsResponse",
  "ProjectArtifactContentResponse",
  "GovernedRunEvidenceResponse"
];

const requiredErrorCodes = [
  "invalid_run_request",
  "invalid_confirmation_request",
  "run_not_found",
  "schema_not_found",
  "idempotency_conflict",
  "permission_denied",
  "tool_input_schema_invalid",
  "tool_output_schema_invalid",
  "protocol_drift_detected",
  "invalid_artifact_request",
  "artifact_cursor_invalid",
  "artifact_range_not_satisfiable",
  "artifact_not_found",
  "artifact_gone",
  "artifact_content_changed",
  "artifact_content_too_large",
  "artifact_preview_unsupported",
  "invalid_governed_evidence_request",
  "governed_evidence_cursor_invalid",
  "governed_evidence_gone"
];

const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const waggleRoot = resolve(scriptDir, "..");
const sdkRoot = resolve(process.env.WAGGLE_SDK_DIR ?? resolve(waggleRoot, "..", "waggle-sdk"));
const failures = [];

const [{ controlPlaneRoutes }, { createOpenApiDocument }, { waggleClientResourceRoutes }, protocol, sdk] = await Promise.all([
  import(relativeModuleUrl("apps/control-plane/dist/routes/index.js")),
  import(relativeModuleUrl("apps/control-plane/dist/http/system-http-routes.js")),
  import(pathToFileURL(resolve(sdkRoot, "dist/client/resource-routes.js")).href),
  import(relativeModuleUrl("packages/protocol/dist/index.js")),
  import(pathToFileURL(resolve(sdkRoot, "dist/index.js")).href)
]);

const serverRoutes = new Set(controlPlaneRoutes.map((route) => routeKey(route.method, route.path)));
const seenServerRoutes = new Set();
for (const route of controlPlaneRoutes) {
  const key = routeKey(route.method, route.path);
  if (seenServerRoutes.has(key)) failures.push(`duplicate Control Plane route metadata: ${key}`);
  seenServerRoutes.add(key);
}

for (const route of waggleClientResourceRoutes) {
  const key = routeKey(route.method, route.path);
  if (!serverRoutes.has(key)) failures.push(`SDK route is missing from Control Plane route metadata: ${route.resource} -> ${key}`);
}

const schemaDescriptors = protocol.sdkSchemaDescriptors ?? [];
const schemaTypeNames = new Set(schemaDescriptors.map((descriptor) => descriptor.typeName));
const jsonSchemaIds = new Set((protocol.sdkJsonSchemaContracts ?? []).map((schema) => schema.$id));
for (const typeName of requiredSchemaTypeNames) {
  if (!schemaTypeNames.has(typeName)) failures.push(`protocol schema descriptor missing: ${typeName}`);
}
for (const descriptor of schemaDescriptors) {
  if (!jsonSchemaIds.has(descriptor.id)) failures.push(`protocol JSON schema missing for descriptor ${descriptor.typeName}: ${descriptor.id}`);
}

const errorCodes = new Set((protocol.waggleErrorCodeRegistry ?? []).map((entry) => entry.code));
for (const code of requiredErrorCodes) {
  if (!errorCodes.has(code)) failures.push(`protocol error code missing: ${code}`);
}

const protocolSha = createHash("sha256").update(JSON.stringify(protocol.sdkJsonSchemaContracts ?? [])).digest("hex");
if (sdk.sdkCompatibility?.generatedFromProtocolSha !== protocolSha) {
  failures.push(`SDK generatedFromProtocolSha mismatch: sdk=${sdk.sdkCompatibility?.generatedFromProtocolSha ?? "missing"} protocol=${protocolSha}`);
}
if (!sdk.sdkCompatibility?.supportedApiVersions?.includes("waggle.v1")) failures.push("SDK compatibility metadata missing waggle.v1 API support");
if (!sdk.sdkCompatibility?.supportedProtocolVersions?.includes("waggle.v1alpha7")) failures.push("SDK compatibility metadata missing waggle.v1alpha7 protocol support");

const openApi = createOpenApiDocument();
const openApiSchemas = new Set(Object.keys(openApi?.components?.schemas ?? {}));
for (const typeName of requiredSchemaTypeNames) {
  if (!openApiSchemas.has(typeName)) failures.push(`OpenAPI components.schemas missing: ${typeName}`);
}
if (openApi?.components?.securitySchemes?.bearerAuth === undefined) failures.push("OpenAPI bearerAuth security scheme missing");
if (openApi?.paths?.["/waggle/v1/runs/{runId}/events/stream"]?.get?.responses?.["200"]?.content?.["text/event-stream"] === undefined) failures.push("OpenAPI SSE event stream response missing text/event-stream content");
if (openApi?.paths?.["/waggle/v1/runs/{runId}/events:stream"]?.get?.responses?.["200"]?.content?.["text/event-stream"] === undefined) failures.push("OpenAPI canonical SSE event stream response missing text/event-stream content");
if (openApi?.paths?.["/waggle/v1/projects:upsert"]?.post?.requestBody?.content?.["application/json"]?.schema?.$ref !== "#/components/schemas/CreateProjectRequest") failures.push("OpenAPI project upsert request body must reference CreateProjectRequest schema");
if (openApi?.paths?.["/waggle/v1/sessions/{sessionId}/runs"]?.post?.requestBody?.content?.["application/json"]?.schema?.$ref !== "#/components/schemas/CreateSessionRunRequest") failures.push("OpenAPI session run request body must reference CreateSessionRunRequest schema");
if (openApi?.paths?.["/waggle/v1/sessions/{sessionId}/runs"]?.get?.responses?.["200"]?.content?.["application/json"]?.schema?.$ref !== "#/components/schemas/AgentRunListResponse") failures.push("OpenAPI session run list response must reference AgentRunListResponse schema");
if (openApi?.paths?.["/waggle/v1/projects/{projectId}/artifacts"]?.get?.responses?.["200"]?.content?.["application/json"]?.schema?.$ref !== "#/components/schemas/ProjectArtifactsResponse") failures.push("OpenAPI artifact list response must reference ProjectArtifactsResponse schema");
if (openApi?.paths?.["/waggle/v1/projects/{projectId}/artifacts/{artifactId}/content"]?.get?.responses?.["200"]?.content?.["application/json"]?.schema?.$ref !== "#/components/schemas/ProjectArtifactContentResponse") failures.push("OpenAPI artifact content response must reference ProjectArtifactContentResponse schema");
if (openApi?.paths?.["/waggle/v1/runs/{runId}/governed-evidence"]?.get?.responses?.["200"]?.content?.["application/json"]?.schema?.$ref !== "#/components/schemas/GovernedRunEvidenceResponse") failures.push("OpenAPI governed evidence response must reference GovernedRunEvidenceResponse schema");

const compatibilityMatrixPath = process.env.WAGGLE_COMPATIBILITY_MATRIX;
if (compatibilityMatrixPath) {
  await assertCompatibilityMatrixIncludesProtocolSha(resolve(compatibilityMatrixPath), protocolSha);
}

if (failures.length > 0) {
  console.error("Contract drift detected:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Contract drift check passed: ${serverRoutes.size} server routes, ${waggleClientResourceRoutes.length} SDK routes, ${schemaDescriptors.length} schemas, ${errorCodes.size} error codes.`);

function relativeModuleUrl(path) {
  return pathToFileURL(resolve(waggleRoot, path)).href;
}

function routeKey(method, path) {
  return `${method.toUpperCase()} ${normalizePath(path)}`;
}

function normalizePath(path) {
  return path.replace(/\/:([A-Za-z0-9_]+)/g, "/{$1}");
}

async function assertCompatibilityMatrixIncludesProtocolSha(matrixPath, protocolSha) {
  try {
    await access(matrixPath);
  } catch {
    failures.push(`compatibility matrix not found: ${matrixPath}`);
    return;
  }
  const compatibilityMatrix = await readFile(matrixPath, "utf8");
  if (!compatibilityMatrix.includes(protocolSha)) failures.push(`compatibility matrix missing protocol SHA ${protocolSha}`);
}
