/** TypeScript declarations for the Node ESM build-only integrity helper. */
export const SOURCE_DIGEST_SCHEME: "ilwir-runtime-source-v1";
export type SourceIntegrityResult = {
  status: "complete" | "unverifiable";
  scheme: typeof SOURCE_DIGEST_SCHEME;
  algorithm: "sha256";
  digest: string | null;
  files: number;
};
export function computeRuntimeSourceDigest(root: string): SourceIntegrityResult;
