export const sdkCompatibility = {
  sdkVersion: "0.1.0",
  supportedApiVersions: ["waggle.v1alpha1"],
  generatedFromProtocolSha: "TBD",
} as const;

export function createWaggleClient(): never {
  throw new Error("createWaggleClient is not implemented in the workspace skeleton yet.");
}
