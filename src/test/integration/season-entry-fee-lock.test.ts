import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20260901020000_concurrency_and_season_integrity.sql"),
  "utf8",
);

describe("league season entry-fee lock", () => {
  it("uses a database trigger instead of trusting an organizer screen", () => {
    expect(sql).toContain("FUNCTION public.guard_league_season_entry_fee_update");
    expect(sql).toMatch(/BEFORE UPDATE ON public\.league_seasons/);
  });

  it("rejects a fee mutation after the league is active or complete", () => {
    expect(sql).toMatch(/OLD\.status IN \('active', 'completed'\)/);
    expect(sql).toMatch(/NEW\.entry_fee_cents IS DISTINCT FROM OLD\.entry_fee_cents/);
    expect(sql).toContain("league_season_entry_fee_locked");
  });

  it("does not lock other legitimate season updates", () => {
    expect(sql).toContain("RETURN NEW;");
  });
});
