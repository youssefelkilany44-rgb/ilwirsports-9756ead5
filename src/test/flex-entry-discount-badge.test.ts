import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Flex entry sheet — member fee discount badge guards.
 *
 * The badge (MemberFeeDiscount) surfaces Pro 10% / Elite 25% savings inline
 * on the flex join sheet's payment step, mirroring the team-league register
 * route. Free seasons render no badge (nothing to discount).
 */

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const SHEET = "src/components/leagues/flex/FlexJoinSheet.tsx";
const BADGE = "src/components/membership/MemberFeeDiscount.tsx";

describe("FlexJoinSheet — MemberFeeDiscount mounted on the payment step", () => {
  const src = read(SHEET);

  it("imports and mounts MemberFeeDiscount inside the paid branch", () => {
    expect(src).toContain('import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount"');
    const mount = src.indexOf("<MemberFeeDiscount");
    expect(mount).toBeGreaterThan(-1);
    // Must be gated on isPaid — free entries have nothing to discount.
    const gate = src.slice(Math.max(0, mount - 200), mount);
    expect(gate).toContain("isPaid &&");
  });

  it("passes the raw season fee so tier math happens in one place", () => {
    expect(src).toMatch(/<MemberFeeDiscount feeCents=\{entry\} \/>/);
    // entry derives from entry_fee_cents — never a pre-discounted value.
    expect(src).toMatch(/const entry = season\.entry_fee_cents \?\? 0;/);
    expect(src).not.toMatch(/feeCents=\{(?!entry\b)[^}]*discount/i);
  });

  it("badge lives on step 3 (payment/review), not division selection", () => {
    const step3Idx = src.indexOf('step === 3 && !embed');
    const badgeIdx = src.indexOf("flex-entry-discount-badge");
    expect(step3Idx).toBeGreaterThan(-1);
    expect(badgeIdx).toBeGreaterThan(step3Idx);
    // And before any HitPay CTA block on the same step.
    const hitpayIdx = src.indexOf("isPlatformLeague ?");
    if (hitpayIdx > -1) expect(badgeIdx).toBeLessThan(hitpayIdx);
  });

  it("exposes a stable QA testid", () => {
    expect(src).toContain('data-testid="flex-entry-discount-badge"');
  });
});

describe("MemberFeeDiscount — tier contract integrity", () => {
  const badge = read(BADGE);

  it("keeps Pro=10% / Elite=25% aligned with membership-perks registry tiers", () => {
    expect(badge).toContain('hasPerk(tier, "fees.leagueDiscount25")');
    expect(badge).toContain('hasPerk(tier, "fees.leagueDiscount10")');
    expect(badge).toMatch(/pct = 25/);
    expect(badge).toMatch(/pct = 10/);

    const perks = read("src/lib/membership-perks.ts");
    // The generic fees.discount10/25 keys are retired: the charge and the badge
    // both read the league pair, so that pair is the only one the registry may carry.
    expect(perks).toMatch(/"fees\.leagueDiscount10": "pro"/);
    expect(perks).toMatch(/"fees\.leagueDiscount25": "elite"/);
    expect(perks).not.toContain('"fees.discount10"');
    expect(perks).not.toContain('"fees.discount25"');
  });

  it("free users get an honest teaser, never a fake applied discount", () => {
    expect(badge).toContain("Pro saves 10% · Elite 25%");
  });

  it("savings use the server charge helper: saved = base − charged (MEM-04)", () => {
    expect(badge).toContain('import { applyLeagueMemberDiscount } from "@/lib/competition-pricing"');
    expect(badge).toMatch(/feeCents - applyLeagueMemberDiscount\(feeCents, pct\)/);
  });

  it("renders nothing while membership loads (no flash of wrong price)", () => {
    // The guard is stronger than the original two-clause version: an errored or
    // unresolved membership read must also render nothing, because a failed read
    // that falls back to "free" would print a price the member does not pay.
    // Assert every clause is present rather than pinning one exact string.
    const guard = badge.match(/if \(([^)]*)\) return null;/);
    expect(guard).not.toBeNull();
    for (const clause of ["isLoading", "isError", "!isResolved", "!tier", "!feeCents"]) {
      expect(guard![1]).toContain(clause);
    }
  });
});

