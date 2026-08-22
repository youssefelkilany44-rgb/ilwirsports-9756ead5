import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Guards the wiring for the two membership XP perks:
 *   1. Golden Session tier bonus (1.5× for plus/pro/elite) — the daily award
 *      hook must invoke award_golden_session_tier_bonus after the base award.
 *   2. Monthly membership boost — the grant function + cron must exist.
 *
 * Static source guards (no DB): the SQL runs only when the owner applies the
 * migration, so we assert the code+migration shape is present and correct.
 */
const goldenHook = readFileSync(
  "src/routes/api/public/hooks/golden-session-award.ts",
  "utf8",
);
const goldenSql = readFileSync(
  "supabase/migrations/20260823140000_golden_session_tier_bonus.sql",
  "utf8",
);
const monthlySql = readFileSync(
  "supabase/migrations/20260823140100_monthly_membership_xp_boost.sql",
  "utf8",
);

describe("golden session tier bonus", () => {
  it("the award hook calls the tier-bonus RPC after the base award", () => {
    // Base +60 award still present…
    expect(goldenHook).toContain('_reason: "golden_session"');
    // …followed by the membership bonus RPC.
    expect(goldenHook).toContain("award_golden_session_tier_bonus");
    expect(goldenHook).toContain("_base: GOLDEN_XP");
  });

  it("the migration awards members only, idempotently, kept out of store boosts", () => {
    expect(goldenSql).toContain("FUNCTION public.award_golden_session_tier_bonus");
    // members only (no free)
    expect(goldenSql).toMatch(/v_tier = 'free'[\s\S]*RETURN/);
    // 1.5× = base + 50%
    expect(goldenSql).toContain("floor(_base * 0.5)");
    // distinct reason for dedupe + excluded from the boost multiplier
    expect(goldenSql).toContain("golden_tier_bonus");
    expect(goldenSql).toMatch(/xp_events_apply_boost[\s\S]*golden_tier_bonus/);
  });
});

describe("monthly membership boost", () => {
  it("grants a per-month, per-user boost only to pro/elite, matching store values", () => {
    expect(monthlySql).toContain("FUNCTION public.grant_monthly_membership_boosts");
    expect(monthlySql).toContain("m.tier IN ('pro', 'elite')");
    // store-consistent: 2× multiplier, 24h (pro) / 168h (elite)
    expect(monthlySql).toMatch(/multiplier[\s\S]*2,/);
    expect(monthlySql).toContain("'elite' THEN 168 ELSE 24");
    expect(monthlySql).toContain("source = 'membership'");
    // idempotent per calendar month
    expect(monthlySql).toContain("date_trunc('month', now())");
  });

  it("schedules a guarded monthly cron", () => {
    expect(monthlySql).toContain("grant-monthly-membership-boosts");
    expect(monthlySql).toContain("'0 1 1 * *'");
    expect(monthlySql).toMatch(/pg_extension WHERE extname = 'pg_cron'/);
  });
});
