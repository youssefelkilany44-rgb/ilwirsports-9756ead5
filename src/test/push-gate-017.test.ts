/**
 * Pins the push gate added after the 2026-10-07 Lovable build break
 * (undeclared `@capacitor/push-notifications` import → "Build errors need
 * fixing", publishing blocked). If any of these regress, an agent can again
 * push code that passes tsc but fails Lovable's clean build.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("pre-push gate (Spec 017 FR-017-50)", () => {
  const guard = read("scripts/pre-push-main-guard.cjs");
  it("runs the CodeRabbit-style diff review", () => {
    expect(guard).toContain("scripts/review-diff.cjs");
  });
  it("checks bun.lock with --frozen-lockfile like Lovable's install", () => {
    expect(guard).toContain("bun install --frozen-lockfile --dry-run");
  });
  it("keeps the full TypeScript invocation and allows 20 minutes for slow compiler runs", () => {
    expect(guard).toMatch(
      /sh\(`"\$\{process\.execPath\}" node_modules\/typescript\/bin\/tsc --noEmit`, \{\s*timeout: 1_200_000,\s*env: \{ \.\.\.process\.env, NODE_OPTIONS: "--max-old-space-size=8192" \},\s*\}\);/,
    );
    expect(guard).toContain('ok("tsc --noEmit")');
  });
  it("runs a production vite build when build boundaries change", () => {
    expect(guard).toContain("node_modules/vite/bin/vite.js build");
    expect(guard).toContain("--max-old-space-size=8192");
  });
  it("keeps the A-B-A guard marker check", () => {
    expect(guard).toContain("revision(key) !== startedAt");
  });
});

describe("review-diff rules", () => {
  const rev = read("scripts/review-diff.cjs");
  it.each([
    "R1-undeclared-dependency",
    "R2-server-import-in-client",
    "R3-eval-on-workers",
    "R4-secret-in-source",
    "R5-mcp-service-role-unguarded",
    "R6-swallowed-error-money-path",
    "R7-payment-status-enum",
    "R9-lockfile-drift",
    "R10-guard-stripped",
    "R11-edited-applied-migration",
  ])("has rule %s", (rule) => {
    expect(rev).toContain(rule);
  });
  it("blocks on Critical/Major only", () => {
    expect(rev).toMatch(/severity === "critical" \|\| x\.severity === "major"/);
  });
});

describe("hook installer", () => {
  it("routes pushes to main through the full guard", () => {
    const inst = read("scripts/install-git-hooks.cjs");
    expect(inst).toContain("refs/heads/main");
    expect(inst).toContain("pre-push-main-guard.cjs");
  });
});

describe("the protected preview-auth guard is present", () => {
  it("previewAuthStorage keeps the revision guard", () => {
    expect(read("src/integrations/supabase/previewAuthStorage.ts")).toContain("revision(key) !== startedAt");
  });
});
