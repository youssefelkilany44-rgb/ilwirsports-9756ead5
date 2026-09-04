import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("P3: confirm_flex_match_result repair in 20260904030650", () => {
  const migrationPath = resolve(
    process.cwd(),
    "supabase/migrations/20260904030650_honours_award_metadata.sql",
  );
  const sql = readFileSync(migrationPath, "utf-8");

  it("contains the deep-link route mapping /flexmatch/$leagueId/$matchId", () => {
    expect(sql).toContain("/flexmatch/$leagueId/$matchId");
    expect(sql).toContain("'/flexmatch/' || v_league::text || '/' || r.match_id::text");
  });

  it("resolves v_league from league_seasons via m.season_id", () => {
    expect(sql).toContain("SELECT s.league_id INTO v_league");
    expect(sql).toContain("FROM public.league_seasons s");
    expect(sql).toContain("WHERE s.id = m.season_id;");
  });

  it("routes organizer dispute alerts to /leagues/$leagueId/console?tab=disputes", () => {
    expect(sql).toContain("'/leagues/' || v_league::text || '/console?tab=disputes'");
  });

  it("negative control: must NOT contain the dead route /leagues/season/", () => {
    expect(sql).not.toContain("/leagues/season/");
  });

  it("preserves the honours award metadata (match_id, result_id, actor)", () => {
    expect(sql).toContain("'match_id', r.match_id");
    expect(sql).toContain("'result_id', p_result_id");
    expect(sql).toContain("'actor', v_actor");
    expect(sql).toContain("'flex_honours'");
  });
});
