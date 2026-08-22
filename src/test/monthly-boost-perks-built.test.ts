import { describe, it, expect } from "vitest";
import { hasPerk, isPerkUnbuilt } from "@/lib/membership-perks";

/**
 * The monthly membership XP boost perks shipped end-to-end (migration
 * 20260823140100: grant_monthly_membership_boosts + monthly pg_cron, applied to
 * prod). They must no longer be flagged "Coming soon", and their tier gates must
 * still hold: Pro earns the 24h boost, Elite the 7-day boost.
 */
describe("monthly membership boost — now built", () => {
  it("boost.24hMonthly / boost.7dMonthly are no longer marked unbuilt", () => {
    expect(isPerkUnbuilt("boost.24hMonthly")).toBe(false);
    expect(isPerkUnbuilt("boost.7dMonthly")).toBe(false);
  });

  it("keeps the Pro / Elite tier gates", () => {
    // 24h monthly boost → Pro and above
    expect(hasPerk("plus", "boost.24hMonthly")).toBe(false);
    expect(hasPerk("pro", "boost.24hMonthly")).toBe(true);
    expect(hasPerk("elite", "boost.24hMonthly")).toBe(true);
    // 7-day monthly boost → Elite only
    expect(hasPerk("pro", "boost.7dMonthly")).toBe(false);
    expect(hasPerk("elite", "boost.7dMonthly")).toBe(true);
  });
});
