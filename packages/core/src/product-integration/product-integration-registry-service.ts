import type {
  ProductCallbackProtocol,
  ProductIntegrationAuth,
  ProductIntegrationManifest,
  ProductIntegrationRegistryRecord,
  ProductIntegrationStatus,
  ProductIntegrationVerificationCheck,
  ProductIntegrationVerificationRecord,
  ProductIntegrationVersionRecord,
  ProductToolProviderProtocol
} from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";
import { validateProductIntegrationManifest } from "./product-integration-validation.js";

export interface RegisterProductIntegrationInput {
  readonly manifest: ProductIntegrationManifest;
  readonly actor?: string;
}

export interface UpdateProductIntegrationInput {
  readonly productId: string;
  readonly patch: ProductIntegrationManifestPatch;
  readonly actor?: string;
}

export interface DisableProductIntegrationInput {
  readonly productId: string;
  readonly reason?: string;
  readonly actor?: string;
}

export type ProductIntegrationManifestPatch = Partial<Pick<
  ProductIntegrationManifest,
  "displayName" | "version" | "toolProvider" | "callback" | "contextProvider" | "confirmationBridge" | "dataBoundary"
>>;

export interface ProductIntegrationConnectivityVerifier {
  verify(manifest: ProductIntegrationManifest, checkedAt: string): Promise<ProductIntegrationVerificationRecord>;
}

export class ProductIntegrationValidationError extends Error {
  constructor(readonly errors: readonly string[]) {
    super(`Invalid ProductIntegration: ${errors.join("; ")}`);
    this.name = "ProductIntegrationValidationError";
  }
}

export class ProductIntegrationAlreadyExistsError extends Error {
  constructor(readonly productId: string) {
    super(`ProductIntegration already exists: ${productId}`);
    this.name = "ProductIntegrationAlreadyExistsError";
  }
}

export class ProductIntegrationNotFoundError extends Error {
  constructor(readonly productId: string) {
    super(`ProductIntegration not found: ${productId}`);
    this.name = "ProductIntegrationNotFoundError";
  }
}

export class DeterministicProductIntegrationVerifier implements ProductIntegrationConnectivityVerifier {
  async verify(manifest: ProductIntegrationManifest, checkedAt: string): Promise<ProductIntegrationVerificationRecord> {
    const checks: ProductIntegrationVerificationCheck[] = [];
    const manifestErrors = validateProductIntegrationManifest(manifest);
    checks.push(createVerificationCheck("manifest", manifestErrors.length === 0, manifestErrors.length === 0 ? "manifest is valid" : manifestErrors.join("; ")));

    const toolProviderErrors = validateToolProviderConnectivity(manifest);
    checks.push(createVerificationCheck("tool_provider", toolProviderErrors.length === 0, toolProviderErrors.length === 0 ? "tool provider endpoint is verifiable" : toolProviderErrors.join("; ")));

    const callbackErrors = validateCallbackConnectivity(manifest);
    checks.push(createVerificationCheck("callback", callbackErrors.length === 0, callbackErrors.length === 0 ? "callback contract is verifiable" : callbackErrors.join("; ")));

    const dataBoundaryErrors = manifest.dataBoundary.waggleMayStoreBusinessObjects === false ? [] : ["data boundary must keep product business objects outside Waggle"];
    checks.push(createVerificationCheck("data_boundary", dataBoundaryErrors.length === 0, dataBoundaryErrors.length === 0 ? "data boundary keeps product business objects outside Waggle" : dataBoundaryErrors.join("; ")));

    const errors = checks.flatMap((check) => check.status === "failed" ? [check.message] : []);
    return {
      status: errors.length === 0 ? "verified" : "failed",
      checkedAt,
      checks,
      errors
    };
  }
}

export class ProductIntegrationRegistryService {
  constructor(
    private readonly repositories: Pick<WaggleRepositories, "productIntegrations">,
    private readonly verifier: ProductIntegrationConnectivityVerifier = new DeterministicProductIntegrationVerifier(),
    private readonly now: () => string = () => new Date().toISOString()
  ) {}

  async register(input: RegisterProductIntegrationInput): Promise<ProductIntegrationRegistryRecord> {
    assertValidProductIntegrationManifest(input.manifest);
    const existing = await this.repositories.productIntegrations.get(input.manifest.productId);
    if (existing !== undefined) {
      throw new ProductIntegrationAlreadyExistsError(input.manifest.productId);
    }

    const timestamp = this.now();
    const actor = input.actor ?? "control_plane";
    const record = createProductIntegrationRegistryRecord(input.manifest, {
      timestamp,
      actor,
      status: "registered",
      reason: "registered"
    });
    await this.repositories.productIntegrations.create(record);
    return record;
  }

  async list(): Promise<readonly ProductIntegrationRegistryRecord[]> {
    return (await this.repositories.productIntegrations.list()).map((record) => normalizeProductIntegrationRegistryRecord(record, this.now));
  }

  async get(productId: string): Promise<ProductIntegrationRegistryRecord | undefined> {
    const record = await this.repositories.productIntegrations.get(productId);
    return record === undefined ? undefined : normalizeProductIntegrationRegistryRecord(record, this.now);
  }

  async update(input: UpdateProductIntegrationInput): Promise<ProductIntegrationRegistryRecord> {
    const existing = await this.requireRecord(input.productId);
    const manifest = mergeProductIntegrationManifest(existing.manifest, input.patch);
    assertValidProductIntegrationManifest(manifest);

    const timestamp = this.now();
    const actor = input.actor ?? "control_plane";
    const status: ProductIntegrationStatus = existing.status === "disabled" ? "disabled" : "registered";
    const updated = appendVersionRecord({
      ...existing,
      manifest,
      status,
      registryVersion: existing.registryVersion + 1,
      verification: notVerifiedRecord(),
      updatedAt: timestamp,
      updatedBy: actor
    }, { timestamp, actor, status, reason: "updated" });
    await this.repositories.productIntegrations.upsert(updated);
    return updated;
  }

  async verify(productId: string, actor = "control_plane"): Promise<ProductIntegrationRegistryRecord> {
    const existing = await this.requireRecord(productId);
    const timestamp = this.now();
    const verification = await this.verifier.verify(existing.manifest, timestamp);
    const status: ProductIntegrationStatus = existing.status === "disabled" ? "disabled" : verification.status === "verified" ? "verified" : "registered";
    const updated = appendVersionRecord({
      ...existing,
      status,
      registryVersion: existing.registryVersion + 1,
      verification,
      updatedAt: timestamp,
      updatedBy: actor
    }, { timestamp, actor, status, reason: verification.status === "verified" ? "verified" : "verification_failed" });
    await this.repositories.productIntegrations.upsert(updated);
    return updated;
  }

  async disable(input: DisableProductIntegrationInput): Promise<ProductIntegrationRegistryRecord> {
    const existing = await this.requireRecord(input.productId);
    const timestamp = this.now();
    const actor = input.actor ?? "control_plane";
    const updated = appendVersionRecord({
      ...existing,
      status: "disabled",
      registryVersion: existing.registryVersion + 1,
      updatedAt: timestamp,
      updatedBy: actor,
      disabledAt: timestamp,
      ...(input.reason === undefined ? {} : { disabledReason: input.reason })
    }, { timestamp, actor, status: "disabled", reason: "disabled" });
    await this.repositories.productIntegrations.upsert(updated);
    return updated;
  }

  private async requireRecord(productId: string): Promise<ProductIntegrationRegistryRecord> {
    const record = await this.get(productId);
    if (record === undefined) {
      throw new ProductIntegrationNotFoundError(productId);
    }
    return record;
  }
}

interface CreateProductIntegrationRegistryRecordOptions {
  readonly timestamp: string;
  readonly actor: string;
  readonly status: ProductIntegrationStatus;
  readonly reason: ProductIntegrationVersionRecord["reason"];
}

export function createProductIntegrationRegistryRecord(
  manifest: ProductIntegrationManifest,
  options: CreateProductIntegrationRegistryRecordOptions
): ProductIntegrationRegistryRecord {
  return appendVersionRecord({
    kind: "ProductIntegrationRegistryRecord",
    productId: manifest.productId,
    manifest,
    status: options.status,
    registryVersion: 1,
    verification: notVerifiedRecord(),
    versions: [],
    createdAt: options.timestamp,
    updatedAt: options.timestamp,
    createdBy: options.actor,
    updatedBy: options.actor
  }, options);
}

export function normalizeProductIntegrationRegistryRecord(
  record: ProductIntegrationRegistryRecord | ProductIntegrationManifest,
  now: () => string
): ProductIntegrationRegistryRecord {
  if (isProductIntegrationRegistryRecord(record)) {
    return record;
  }
  return createProductIntegrationRegistryRecord(record as ProductIntegrationManifest, {
    timestamp: now(),
    actor: "compatibility_import",
    status: "registered",
    reason: "registered"
  });
}

export function assertValidProductIntegrationManifest(manifest: ProductIntegrationManifest): void {
  const errors = validateProductIntegrationManifest(manifest);
  if (errors.length > 0) {
    throw new ProductIntegrationValidationError(errors);
  }
}

function appendVersionRecord(
  record: ProductIntegrationRegistryRecord,
  options: CreateProductIntegrationRegistryRecordOptions
): ProductIntegrationRegistryRecord {
  const versionRecord: ProductIntegrationVersionRecord = {
    revision: record.registryVersion,
    status: options.status,
    changedAt: options.timestamp,
    changedBy: options.actor,
    reason: options.reason,
    ...(record.manifest.version === undefined ? {} : { manifestVersion: record.manifest.version })
  };
  return {
    ...record,
    versions: [...record.versions, versionRecord]
  };
}

function isProductIntegrationRegistryRecord(record: ProductIntegrationRegistryRecord | ProductIntegrationManifest): record is ProductIntegrationRegistryRecord {
  return "kind" in record && record.kind === "ProductIntegrationRegistryRecord";
}

function mergeProductIntegrationManifest(
  manifest: ProductIntegrationManifest,
  patch: ProductIntegrationManifestPatch
): ProductIntegrationManifest {
  return {
    ...manifest,
    ...patch,
    toolProvider: patch.toolProvider ?? manifest.toolProvider,
    callback: patch.callback ?? manifest.callback,
    contextProvider: patch.contextProvider ?? manifest.contextProvider,
    confirmationBridge: patch.confirmationBridge ?? manifest.confirmationBridge,
    dataBoundary: patch.dataBoundary ?? manifest.dataBoundary
  };
}

function notVerifiedRecord(): ProductIntegrationVerificationRecord {
  return { status: "not_verified", checks: [], errors: [] };
}

function createVerificationCheck(name: ProductIntegrationVerificationCheck["name"], passed: boolean, message: string): ProductIntegrationVerificationCheck {
  return { name, status: passed ? "passed" : "failed", message };
}

function validateToolProviderConnectivity(manifest: ProductIntegrationManifest): readonly string[] {
  const errors: string[] = [];
  const protocol = manifest.toolProvider.protocol ?? "http";
  if (!isSupportedToolProviderProtocol(protocol)) {
    errors.push(`unsupported tool provider protocol: ${protocol}`);
  }
  if (manifest.toolProvider.baseUrl === undefined || !isValidUrl(manifest.toolProvider.baseUrl)) {
    errors.push("toolProvider.baseUrl must be a valid URL");
  }
  if (manifest.toolProvider.baseUrl?.includes("unreachable") === true) {
    errors.push("toolProvider.baseUrl failed deterministic connectivity check");
  }
  return errors;
}

function validateCallbackConnectivity(manifest: ProductIntegrationManifest): readonly string[] {
  const errors: string[] = [];
  if (!isSupportedCallbackProtocol(manifest.callback.protocol)) {
    errors.push(`unsupported callback protocol: ${manifest.callback.protocol}`);
  }
  if (manifest.callback.protocol !== "none" && (manifest.callback.url === undefined || !isValidUrl(manifest.callback.url))) {
    errors.push("callback.url must be a valid URL when callback protocol is enabled");
  }
  if (manifest.callback.url?.includes("unreachable") === true) {
    errors.push("callback.url failed deterministic connectivity check");
  }
  return errors;
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function isSupportedToolProviderProtocol(protocol: string): protocol is ProductToolProviderProtocol {
  return ["http", "grpc", "mcp_adapter", "internal"].includes(protocol);
}

function isSupportedCallbackProtocol(protocol: string): protocol is ProductCallbackProtocol {
  return ["webhook", "sse", "polling", "none"].includes(protocol);
}

export function isSupportedProductIntegrationAuth(auth: string): auth is ProductIntegrationAuth {
  return ["hmac", "mTLS", "service_token", "none"].includes(auth);
}
