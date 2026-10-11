/**
 * Owner rule 2026-10-11: never run a local production build by default.
 * Workflow = push → Lovable builds → test the live URL. The local build needs
 * ~8 GB free commit memory and crashed twice (0xC0000409 / OOM). The checks that
 * caught the 2026-10-07 Lovable break (R1 undeclared import, frozen lockfile)
 * do not need a build and must stay.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const guard = readFileSync(path.join(process.cwd(), "scripts/pre-push-main-guard.cjs"), "utf8");

describe("push gate: no local build unless explicitly forced", () => {
  it("skips the build for boundary changes unless --build is passed", () => {
    expect(guard).toMatch(/if \(!forceBuild && \(boundary \|\| newImport\)\)/);
    expect(guard).toMatch(/production build NOT run locally \(owner rule: no local builds/);
  });

  it("still runs the build only on an explicit --build", () => {
    expect(guard).toMatch(/else if \(forceBuild\)/);
    expect(guard).toContain('process.argv.includes("--build")');
  });

  // NEGATIVE CONTROL: the build-free safety checks are still wired.
  it("keeps the diff review and frozen-lockfile checks", () => {
    expect(guard).toContain("scripts/review-diff.cjs");
    expect(guard).toContain("bun install --frozen-lockfile --dry-run");
  });
});
