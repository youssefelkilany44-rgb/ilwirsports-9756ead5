import { describe, it, expect } from "vitest";
import { resolveNextStep } from "@/lib/next-step";

describe("resolveNextStep", () => {
  it("honours a safe explicit redirect over everything else", () => {
    expect(
      resolveNextStep({
        redirect: "/sessions/abc",
        pendingInviteToken: "tok",
        onboardingComplete: false,
        isStaff: true,
      }),
    ).toBe("/sessions/abc");
  });

  it("ignores unsafe redirects (absolute URL, protocol-relative, backslash)", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil"]) {
      const next = resolveNextStep({
        redirect: bad,
        onboardingComplete: true,
      });
      expect(next, `unsafe redirect leaked: ${bad}`).not.toBe(bad);
    }
  });

  it("resumes a pending invite when no explicit redirect", () => {
    expect(
      resolveNextStep({ pendingInviteToken: "abc123", onboardingComplete: true }),
    ).toBe("/admin/invite/abc123");
  });

  it("encodes invite token to prevent path injection", () => {
    const out = resolveNextStep({ pendingInviteToken: "a/b?c" });
    expect(out).toBe("/admin/invite/a%2Fb%3Fc");
  });

  it("sends not-yet-onboarded users to /onboarding", () => {
    expect(resolveNextStep({ onboardingComplete: false })).toBe("/onboarding");
  });

  it("prefers /admin landing for onboarded staff", () => {
    expect(
      resolveNextStep({ onboardingComplete: true, isStaff: true }),
    ).toBe("/admin");
  });

  it("falls back to / for the default onboarded user", () => {
    expect(resolveNextStep({ onboardingComplete: true })).toBe("/");
    expect(resolveNextStep({})).toBe("/");
  });
});
