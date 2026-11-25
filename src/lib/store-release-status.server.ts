import { projectStoreReleaseStatus, type ReleaseStatusInput } from "./store-release-status";

/**
 * Vite bundles only this exact generated module after the existing version
 * emitter runs. An absent optional module stays unavailable on a fresh checkout.
 * There is no static /version.json fetch, runtime filesystem or environment read.
 * Keep the glob inside the reader so source-only MCP manifest extraction does
 * not execute a Vite macro in a plain Node process.
 */
export function readStoreReleaseStatus(input: ReleaseStatusInput = {}) {
  const modules = import.meta.glob<Record<string, unknown>>("/src/generated/repo-info.ts", {
    eager: true,
  });
  return projectStoreReleaseStatus(modules["/src/generated/repo-info.ts"], input);
}
