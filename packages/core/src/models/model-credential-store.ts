import { createHash } from "node:crypto";

export interface StoredModelSecret {
  readonly secretRef: string;
  readonly providerId: string;
  readonly fingerprint: string;
  readonly expiresAt?: string;
}

export interface ModelCredentialSecretStore {
  storeRunSecret(input: { readonly runId: string; readonly providerId: string; readonly apiKey: string; readonly ttlSeconds?: number; readonly now?: string }): StoredModelSecret;
  resolve(secretRef: string, now?: string): string | undefined;
  revoke(secretRef: string): void;
}

export class InMemoryModelCredentialSecretStore implements ModelCredentialSecretStore {
  readonly #secrets = new Map<string, { readonly apiKey: string; readonly expiresAt?: string }>();

  storeRunSecret(input: { readonly runId: string; readonly providerId: string; readonly apiKey: string; readonly ttlSeconds?: number; readonly now?: string }): StoredModelSecret {
    const now = input.now ?? new Date().toISOString();
    const secretRef = `secret://waggle/runs/${input.runId}/model/${input.providerId}`;
    const expiresAt = input.ttlSeconds === undefined ? undefined : new Date(Date.parse(now) + input.ttlSeconds * 1000).toISOString();
    this.#secrets.set(secretRef, { apiKey: input.apiKey, ...(expiresAt === undefined ? {} : { expiresAt }) });
    return {
      secretRef,
      providerId: input.providerId,
      fingerprint: fingerprintModelSecret(input.apiKey),
      ...(expiresAt === undefined ? {} : { expiresAt })
    };
  }

  resolve(secretRef: string, now = new Date().toISOString()): string | undefined {
    const record = this.#secrets.get(secretRef);
    if (record === undefined) return undefined;
    if (record.expiresAt !== undefined && record.expiresAt <= now) {
      this.#secrets.delete(secretRef);
      return undefined;
    }
    return record.apiKey;
  }

  revoke(secretRef: string): void {
    this.#secrets.delete(secretRef);
  }
}

export function fingerprintModelSecret(value: string): string {
  return `sha256:${createHash("sha256").update(value).digest("hex").slice(0, 16)}`;
}
