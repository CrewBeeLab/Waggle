import { createHash } from "node:crypto";
import type { AgentPackageAuthorSourceBundle, AgentPackageManifest, AgentPackageVersion, ReleaseRecord } from "@crewbeelab/waggle-protocol";
import { isJsonRecord } from "../json/json-contract.js";
import type { WaggleRepositories } from "../storage/repositories.js";
import { compileAgentPackageAuthorSource } from "./agent-package-author-source.js";
import { validateAgentPackageManifest } from "./package-registry.js";

export interface RegisterAgentPackageInput {
  readonly source: AgentPackageManifest | AgentPackageAuthorSourceBundle;
  readonly actor?: AgentPackageVersion["createdBy"];
}

export interface CreateAgentPackageVersionInput extends RegisterAgentPackageInput {
  readonly packageId: string;
}

export interface AgentPackageValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

export interface AgentPackageEvalResult {
  readonly status: "passed" | "failed";
  readonly requiredCases: readonly string[];
  readonly errors: readonly string[];
}

export class AgentPackageRegistryError extends Error {
  constructor(readonly code: string, message: string, readonly details: Readonly<Record<string, unknown>> = {}) {
    super(message);
    this.name = "AgentPackageRegistryError";
  }
}

export class AgentPackageRegistryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "agentPackages" | "agentPackageVersions" | "toolDefinitions" | "releaseRecords">, private readonly now: () => string = () => new Date().toISOString()) {}

  async register(input: RegisterAgentPackageInput): Promise<AgentPackageVersion> {
    const manifest = this.resolveManifest(input.source);
    await this.assertPackageVersionDoesNotExist(manifest.packageId, manifest.version);
    const validation = await this.validateManifest(manifest);
    if (!validation.valid) {
      throw new AgentPackageRegistryError("invalid_agent_package", "AgentPackage manifest failed validation", { errors: validation.errors });
    }

    const version = createAgentPackageVersionRecord(manifest, {
      status: "draft",
      createdAt: this.now(),
      createdBy: input.actor ?? "human"
    });
    await this.repositories.agentPackageVersions.create(version);
    await this.repositories.agentPackages.upsert(manifest);
    return version;
  }

  async listPackages(): Promise<readonly AgentPackageManifest[]> {
    return this.repositories.agentPackages.list();
  }

  async getPackage(packageId: string): Promise<AgentPackageManifest | undefined> {
    return this.repositories.agentPackages.get(packageId);
  }

  async listVersions(packageId: string): Promise<readonly AgentPackageVersion[]> {
    return (await this.repositories.agentPackageVersions.list()).filter((version) => version.packageId === packageId);
  }

  async createVersion(input: CreateAgentPackageVersionInput): Promise<AgentPackageVersion> {
    const manifest = this.resolveManifest(input.source);
    if (manifest.packageId !== input.packageId) {
      throw new AgentPackageRegistryError("agent_package_mismatch", "AgentPackage version source does not match path packageId", { expected: input.packageId, actual: manifest.packageId });
    }
    await this.assertPackageVersionDoesNotExist(manifest.packageId, manifest.version);
    const validation = await this.validateManifest(manifest);
    if (!validation.valid) {
      throw new AgentPackageRegistryError("invalid_agent_package", "AgentPackage manifest failed validation", { errors: validation.errors });
    }
    const version = createAgentPackageVersionRecord(manifest, {
      status: "draft",
      createdAt: this.now(),
      createdBy: input.actor ?? "human"
    });
    await this.repositories.agentPackageVersions.create(version);
    return version;
  }

  async validateVersion(packageId: string, versionValue: string): Promise<{ readonly version: AgentPackageVersion; readonly validation: AgentPackageValidationResult }> {
    const version = await this.requireVersion(packageId, versionValue);
    const manifest = this.requireVersionManifest(version);
    const validation = await this.validateManifest(manifest);
    const updated: AgentPackageVersion = {
      ...version,
      status: validation.valid ? "validated" : "failed_validation",
      validatedAt: this.now(),
      validationErrors: validation.errors
    };
    await this.repositories.agentPackageVersions.upsert(updated);
    return { version: updated, validation };
  }

  async runMinimumEval(packageId: string, versionValue: string): Promise<{ readonly version: AgentPackageVersion; readonly evalResult: AgentPackageEvalResult }> {
    const version = await this.requireVersion(packageId, versionValue);
    const manifest = this.requireVersionManifest(version);
    const requiredCases = manifest.evals;
    const errors = requiredCases.length === 0 ? ["AgentPackage version has no eval cases"] : [];
    const evalResult: AgentPackageEvalResult = { status: errors.length === 0 ? "passed" : "failed", requiredCases, errors };
    const updated: AgentPackageVersion = {
      ...version,
      status: evalResult.status === "passed" ? "approved" : "failed_validation",
      evaledAt: this.now(),
      evalStatus: evalResult.status,
      ...(errors.length === 0 ? {} : { validationErrors: [...(version.validationErrors ?? []), ...errors] })
    };
    await this.repositories.agentPackageVersions.upsert(updated);
    return { version: updated, evalResult };
  }

  async releaseVersion(packageId: string, versionValue: string): Promise<AgentPackageVersion> {
    const validationResult = await this.validateVersion(packageId, versionValue);
    if (!validationResult.validation.valid) {
      throw new AgentPackageRegistryError("invalid_agent_package", "AgentPackage version cannot be released because validation failed", { errors: validationResult.validation.errors });
    }
    const evalResult = await this.runMinimumEval(packageId, versionValue);
    if (evalResult.evalResult.status !== "passed") {
      throw new AgentPackageRegistryError("agent_package_eval_failed", "AgentPackage version cannot be released because minimum eval failed", { errors: evalResult.evalResult.errors });
    }

    const timestamp = this.now();
    await this.markReleasedVersionsRolledBack(packageId, versionValue, timestamp);
    const version = await this.requireVersion(packageId, versionValue);
    const manifest = this.requireVersionManifest(version);
    const released: AgentPackageVersion = { ...version, status: "released", releasedAt: timestamp, evalStatus: "passed" };
    await this.repositories.agentPackageVersions.upsert(released);
    await this.repositories.agentPackages.upsert(manifest);
    await this.repositories.releaseRecords.upsert(createReleaseRecord(released, { createdAt: timestamp, approvedBy: "agent_package_registry", evidence: { validation: "passed", eval: "passed" } }));
    return released;
  }

  async rollbackToVersion(packageId: string, versionValue: string): Promise<AgentPackageVersion> {
    const target = await this.requireVersion(packageId, versionValue);
    if (target.releasedAt === undefined || target.evalStatus !== "passed") {
      throw new AgentPackageRegistryError("agent_package_version_not_releasable_for_rollback", "AgentPackage rollback target must be a previously released version", { packageId, version: versionValue, status: target.status });
    }
    const manifest = this.requireVersionManifest(target);
    const timestamp = this.now();
    await this.markReleasedVersionsRolledBack(packageId, versionValue, timestamp);
    const rolledBackRelease: AgentPackageVersion = { ...target, status: "released", releasedAt: timestamp, evalStatus: target.evalStatus ?? "passed" };
    await this.repositories.agentPackageVersions.upsert(rolledBackRelease);
    await this.repositories.agentPackages.upsert(manifest);
    await this.repositories.releaseRecords.upsert(createReleaseRecord(rolledBackRelease, { createdAt: timestamp, approvedBy: "agent_package_registry", evidence: { rollback: true }, rollbackTarget: target.id }));
    return rolledBackRelease;
  }

  async deprecateVersion(packageId: string, versionValue: string): Promise<AgentPackageVersion> {
    const version = await this.requireVersion(packageId, versionValue);
    const updated: AgentPackageVersion = { ...version, status: "deprecated", deprecatedAt: this.now() };
    await this.repositories.agentPackageVersions.upsert(updated);
    return updated;
  }

  private resolveManifest(source: AgentPackageManifest | AgentPackageAuthorSourceBundle): AgentPackageManifest {
    if (isAgentPackageManifest(source)) {
      return source;
    }
    try {
      return compileAgentPackageAuthorSource(source).manifest;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid AgentPackage author source";
      throw new AgentPackageRegistryError("invalid_agent_package_source", message);
    }
  }

  private async validateManifest(manifest: AgentPackageManifest): Promise<AgentPackageValidationResult> {
    const toolDefinitions = await this.repositories.toolDefinitions.list();
    const errors = validateAgentPackageManifest(manifest, toolDefinitions);
    return { valid: errors.length === 0, errors };
  }

  private async assertPackageVersionDoesNotExist(packageId: string, versionValue: string): Promise<void> {
    const existing = await this.repositories.agentPackageVersions.get(agentPackageVersionId(packageId, versionValue));
    if (existing !== undefined) {
      throw new AgentPackageRegistryError("agent_package_version_already_exists", "AgentPackage version already exists", { packageId, version: versionValue });
    }
  }

  private async requireVersion(packageId: string, versionValue: string): Promise<AgentPackageVersion> {
    const version = await this.repositories.agentPackageVersions.get(agentPackageVersionId(packageId, versionValue));
    if (version === undefined) {
      throw new AgentPackageRegistryError("agent_package_version_not_found", "AgentPackage version not found", { packageId, version: versionValue });
    }
    return version;
  }

  private requireVersionManifest(version: AgentPackageVersion): AgentPackageManifest {
    if (version.manifest === undefined) {
      throw new AgentPackageRegistryError("agent_package_version_manifest_missing", "AgentPackage version record is missing its manifest", { packageId: version.packageId, version: version.version });
    }
    return version.manifest;
  }

  private async markReleasedVersionsRolledBack(packageId: string, exceptVersion: string, timestamp: string): Promise<void> {
    for (const version of await this.listVersions(packageId)) {
      if (version.version !== exceptVersion && version.status === "released") {
        await this.repositories.agentPackageVersions.upsert({ ...version, status: "rolled_back", rolledBackAt: timestamp });
        const existingRelease = await this.repositories.releaseRecords.get(releaseRecordId(version.packageId, version.version));
        if (existingRelease !== undefined) {
          await this.repositories.releaseRecords.upsert({ ...existingRelease, status: "rolled_back" });
        }
      }
    }
  }
}

export function agentPackageVersionId(packageId: string, versionValue: string): string {
  return `${packageId}@${versionValue}`;
}

export function releaseRecordId(packageId: string, versionValue: string): string {
  return agentPackageVersionId(packageId, versionValue);
}

function createReleaseRecord(version: AgentPackageVersion, options: { readonly createdAt: string; readonly approvedBy: string; readonly evidence: ReleaseRecord["evidence"]; readonly rollbackTarget?: string }): ReleaseRecord {
  return {
    id: releaseRecordId(version.packageId, version.version),
    packageId: version.packageId,
    version: version.version,
    status: "released",
    evidence: options.evidence,
    approvedBy: options.approvedBy,
    createdAt: options.createdAt,
    ...(options.rollbackTarget === undefined ? {} : { rollbackTarget: options.rollbackTarget })
  };
}

export function createAgentPackageVersionRecord(manifest: AgentPackageManifest, options: {
  readonly status: AgentPackageVersion["status"];
  readonly createdAt: string;
  readonly createdBy: AgentPackageVersion["createdBy"];
}): AgentPackageVersion {
  return {
    id: agentPackageVersionId(manifest.packageId, manifest.version),
    packageId: manifest.packageId,
    version: manifest.version,
    productId: manifest.productId,
    manifest,
    manifestHash: stableHash(manifest),
    promptHash: stableHash(manifest.profile),
    toolSchemaHash: stableHash(manifest.toolManifest),
    policyHash: stableHash(manifest.policy),
    cardSchemaHash: stableHash(manifest.outputContract ?? {}),
    memoryScopeHash: stableHash(manifest.memoryScope),
    evalHash: stableHash(manifest.evals),
    status: options.status,
    createdBy: options.createdBy,
    createdAt: options.createdAt,
    evalStatus: "not_run"
  };
}

function isAgentPackageManifest(source: AgentPackageManifest | AgentPackageAuthorSourceBundle): source is AgentPackageManifest {
  return isJsonRecord(source) && source.kind === "AgentPackage";
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}
