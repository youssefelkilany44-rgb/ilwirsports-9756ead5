/**
 * Test-time accessor for the `?redirect=` allowlist contract.
 *
 * Source of truth lives in `docs/redirect-allowlist.md` so the spec stays
 * human-readable. This helper parses the doc's "Stage 2 loop guards"
 * section and exposes it as data, so a new redirect-matrix row written
 * tomorrow doesn't accidentally diverge from the documented contract.
 *
 * Used by `src/test/redirect-matrix.test.ts` to assert that every auth
 * surface listed in the spec is rejected by the resolver.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export type RedirectContract = {
  /** Paths that, even when allowlist-safe, must be stripped to avoid loops. */
  authSurfaces: string[];
  /** True if the spec mentions the post-onboarding `/onboarding` guard. */
  guardsPostOnboarding: boolean;
  /** Test files documented in the "Failing-test → spec map" table. */
  failingTestMap: string[];
  /** Absolute path of the parsed doc — surfaced in error messages. */
  docPath: string;
};

let cached: RedirectContract | null = null;

export function readRedirectContract(): RedirectContract {
  if (cached) return cached;
  const docPath = resolve(process.cwd(), "docs/redirect-allowlist.md");
  const md = readFileSync(docPath, "utf8");

  // Pull surfaces from the "Land on an auth surface" bullet.
  const surfaceLine = md.match(/Land on an auth surface[^\n]*\(([^)]+)\)/);
  const authSurfaces = surfaceLine
    ? Array.from(surfaceLine[1].matchAll(/`(\/[a-z/\-]+)`/g)).map((m) => m[1])
    : [];

  const guardsPostOnboarding = /post-onboarding|post onboarding|just completed onboarding/i.test(
    md,
  );

  // Pull every `src/test/...` reference from the "Failing-test → spec map" table.
  const failingTestMap = Array.from(md.matchAll(/`(src\/test\/[^`]+)`/g)).map((m) => m[1]);

  cached = { authSurfaces, guardsPostOnboarding, failingTestMap, docPath };
  return cached;
}
