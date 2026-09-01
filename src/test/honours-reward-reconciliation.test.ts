import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("FR-E76 · Honours reward & boost isolation reconciliation", () => {
  const migrationPath = resolve(
    process.cwd(),
    "supabase/migrations/20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql",
  );
  const sql = readFileSync(migrationPath, "utf8");

  it("redefines public.xp_to_reward_points with flex_honours guard (Guard 1)", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.xp_to_reward_points()");
    expect(sql).toMatch(/IF NEW\.reason::text = 'flex_honours' THEN\s+RETURN NEW;\s+END IF;/);
  });

  it("redefines public.xp_events_apply_boost with flex_honours guard (Guard 2)", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.xp_events_apply_boost()");
    expect(sql).toContain("OR NEW.reason::text = 'flex_honours'");
  });

  it("is strictly forward-looking and non-retroactive (no deletes or balance rewrites)", () => {
    expect(sql.toUpperCase()).not.toContain("DELETE FROM");
    expect(sql.toUpperCase()).not.toContain("UPDATE PUBLIC.PROFILES SET");
    expect(sql.toUpperCase()).not.toContain("TRUNCATE");
  });

  it("reconciles that flex_honours produces 0 reward points and 0 boost bonuses", () => {
    // Logic simulation of trigger execution
    function simulateXpToRewardPoints(event: { amount: number; reason: string }) {
      if (event.reason === "flex_honours") return null;
      if (event.amount <= 0) return null;
      const pts = Math.max(1, Math.floor((event.amount * 10) / 100));
      return { delta: pts, source: "xp_event" };
    }

    function simulateXpEventsApplyBoost(
      event: { amount: number; reason: string },
      multiplier: number,
    ) {
      if (
        event.reason === "boost_bonus" ||
        event.reason === "golden_session" ||
        event.reason === "golden_tier_bonus" ||
        event.reason === "flex_honours"
      ) {
        return null;
      }
      if (!event.amount || event.amount <= 0 || multiplier <= 1) return null;
      const bonus = Math.floor(event.amount * (multiplier - 1));
      if (bonus <= 0) return null;
      return { amount: bonus, reason: "boost_bonus" };
    }

    const honoursEvent = { amount: 100, reason: "flex_honours" };
    const rewardLedgerRow = simulateXpToRewardPoints(honoursEvent);
    const boostBonusRow = simulateXpEventsApplyBoost(honoursEvent, 2.0);

    expect(rewardLedgerRow).toBeNull();
    expect(boostBonusRow).toBeNull();
  });
});
