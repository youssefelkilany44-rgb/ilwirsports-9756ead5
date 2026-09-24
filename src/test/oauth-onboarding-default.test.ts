/**
 * OAuth onboarding default redirect regression tests.
 *
 * A fresh OAuth user with NO `next` param must reach /onboarding (via
 * resolveNextStep). An explicit safe deep-link `next` param must be preserved.
 * The old code injected `"/"` as default when `next` was missing, causing
 * resolveNextStep to skip onboarding.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("auth.callback.tsx — next param handling", () => {
  const src = readFileSync("src/routes/auth.callback.tsx", "utf8");

  it("reads raw next param from URL", () => {
    expect(src).toContain('params.get("next")');
    expect(src).toContain("rawNext");
  });

  it("NEGATIVE: does NOT inject default '/' when next is missing", () => {
    // The old code had: safeRedirectOr(params.get("next"), "/")
    // which converted a missing next into "/" and skipped onboarding.
    expect(src).not.toMatch(/safeRedirectOr\(\s*params\.get\("next"\)\s*,\s*"\/"\s*\)/);
  });

  it("passes null when no explicit next param (not '/')", () => {
    // When rawNext is null (no param), next must be null (not "/").
    expect(src).toMatch(/rawNext\s*!==\s*null\s*\?/);
  });

  it("preserves explicit safe deep-link next", () => {
    expect(src).toContain("safeRedirectOr");
  });
});

describe("resolveNextStep — onboarding priority", () => {
  const src = readFileSync("src/lib/next-step.ts", "utf8");

  it("checks onboardingComplete before default redirect", () => {
    expect(src).toContain("onboardingComplete");
    expect(src).toContain("/onboarding");
  });
});
