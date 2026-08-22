import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * tournament_match_advance_winner must place each feeder's winner into exactly
 * ONE slot of the next match. The original ran both UPDATEs unconditionally, so
 * the first feeder to finish filled home AND away with the same team (plays
 * itself) and the sibling finalist was dropped. Static guard on the fix.
 */
const sql = readFileSync(
  "supabase/migrations/20260823151000_fix_tournament_advance_double_fill.sql",
  "utf8",
);

describe("tournament advance — no double-fill", () => {
  it("recreates the advance trigger function", () => {
    expect(sql).toContain(
      "CREATE OR REPLACE FUNCTION public.tournament_match_advance_winner()",
    );
  });

  it("only advances on the NULL→completed transition", () => {
    expect(sql).toContain("OLD.completed_at IS NOT NULL THEN RETURN NEW");
  });

  it("fills away only when the home write did not happen (IF NOT FOUND)", () => {
    expect(sql).toContain("IF NOT FOUND THEN");
  });

  it("never lets the winner occupy both slots of the next match", () => {
    expect(sql).toContain("away_team_id IS DISTINCT FROM _winner_team");
    expect(sql).toContain("home_team_id IS DISTINCT FROM _winner_team");
  });

  it("does NOT reintroduce the unconditional home-then-away double write", () => {
    // the buggy pattern gated the away write on home being non-null
    expect(sql).not.toContain("home_team_id IS NOT NULL AND away_team_id IS NULL");
  });
});
