import assert from "node:assert/strict";
import { test } from "node:test";
import { BeeLoopV03Modules } from "../packages/core/dist/contracts/index.js";
import {
  calculateBuildManifestHashes,
  loadBuildContractSources,
  resolveWorkspaceRoot
} from "../scripts/build-contract-files.mjs";
import {
  attachBuildManifestHashes,
  createBuildManifest,
  verifyBuildManifest
} from "../scripts/build-manifest-contract.mjs";

const rootDir = resolveWorkspaceRoot();

test("build manifest contract verifies generated source inventory", () => {
  const sources = loadBuildContractSources(rootDir);
  const manifest = attachBuildManifestHashes(
    createBuildManifest(sources, {
      modules: BeeLoopV03Modules,
      generatedAt: "2026-05-16T00:00:00.000Z"
    }),
    calculateBuildManifestHashes(rootDir)
  );

  assert.deepEqual(verifyBuildManifest(manifest, sources, calculateBuildManifestHashes(rootDir)), []);
});

test("build manifest verification rejects stale source hashes", () => {
  const sources = loadBuildContractSources(rootDir);
  const manifest = attachBuildManifestHashes(
    createBuildManifest(sources, {
      modules: BeeLoopV03Modules,
      generatedAt: "2026-05-16T00:00:00.000Z"
    }),
    calculateBuildManifestHashes(rootDir)
  );

  const tamperedManifest = {
    ...manifest,
    hashes: {
      ...manifest.hashes,
      toolRegistry: "not-the-current-tool-registry-hash"
    }
  };

  assert.deepEqual(verifyBuildManifest(tamperedManifest, sources, calculateBuildManifestHashes(rootDir)), [
    "manifest.hashes.toolRegistry must match source file hash"
  ]);
});
