import { describe, it, expect } from "vitest";
import { readRedirectContract } from "@/test/_helpers/redirect-contract";
import { resolveNextStep } from "@/lib/next-step";

/**
 * Doc ↔ code parity.
 *
 * Reads `docs/redirect-allowlist.md` and asserts every auth surface the
 * spec promises the resolver will strip is actually stripped. If a future
 * PR documents a new surface (e.g. /sso/callback) the resolver MUST be
 * updated in the same change or this test fails — keeping the
 * redirect-matrix test cases automatically consistent with the spec.
 */
describe("resolver matches documented allowlist contract", () => {
  const contract = readRedirectContract();

  it("parses at least the four known auth surfaces from the spec", () => {
    expect(contract.authSurfaces.length).toBeGreaterThanOrEqual(4);
    expect(contract.authSurfaces).toContain("/login");
    expect(contract.authSurfaces).toContain("/admin/login");
  });

  it("documents the post-onboarding loop guard", () => {
    expect(contract.guardsPostOnboarding).toBe(true);
  });

  for (const surface of readRedirectContract().authSurfaces) {
    it(`strips documented auth surface: ${surface}`, () => {
      expect(
        resolveNextStep({ redirect: surface, onboardingComplete: true }),
      ).not.toBe(surface);
    });
  }
});
