// 021 T050 / FR-045, FR-010 — an unresolved or errored membership read is "unknown", never Free, and the
// membership page renders exactly one h1 when it is enabled. Source-level: the render needs the auth and
// membership queries, which are not mocked here. The source checks name the branches that must exist.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const HOOK = readFileSync(join(ROOT, "src/hooks/use-membership.ts"), "utf8");
const MEMBERSHIP = readFileSync(join(ROOT, "src/routes/membership.tsx"), "utf8").replace(/\r\n/g, "\n");
const BILLING = readFileSync(join(ROOT, "src/routes/membership.billing.tsx"), "utf8");

// The enabled page renders from its main return onward. The flag-off page returns earlier with its own h1.
const enabledRender = MEMBERSHIP.slice(MEMBERSHIP.indexOf("  return (\n    <div\n      className=\"min-h-screen"));

describe("021 T050 unknown is not Free", () => {
  it("the hook reports tier null, never Free, when the read fails or is unresolved", () => {
    expect(HOOK).toContain("tier: ok ? ((r?.tier ?? null) as MembershipTier | null) : null,");
    expect(HOOK).toContain("tier: null,");
    expect(HOOK).toContain("const isError = isReadyForMembership && q.data?.ok === false;");
  });

  it("the membership page shows a 'Your current plan' label only when the tier is known", () => {
    expect(MEMBERSHIP).toContain("const membershipKnown = isResolved && currentTier !== null;");
    expect(MEMBERSHIP).toContain('membershipKnown && currentTier === "free" ? "Your current plan" : "Always available"');
  });

  it("the membership page hides current-plan indicators behind an explicit status line on error", () => {
    expect(MEMBERSHIP).toContain("Current-plan indicators are hidden until it can be");
  });

  it("the billing page states the status is checking or unavailable, never a plan", () => {
    expect(BILLING).toContain('t("membership.statusUnavailableRetry")');
    expect(BILLING).toContain('t("membership.statusChecking")');
  });
});

describe("021 T050 one h1 on the membership page", () => {
  it("the enabled membership page renders exactly one h1", () => {
    expect(enabledRender.length).toBeGreaterThan(100);
    expect((enabledRender.match(/<h1[\s>]/g) ?? []).length).toBe(1);
  });

  it("the sticky header keeps the 'Membership' label as a paragraph, not a second heading", () => {
    expect(MEMBERSHIP).toContain('<p className="font-display text-sm font-bold text-pearl">Membership</p>');
  });
});
