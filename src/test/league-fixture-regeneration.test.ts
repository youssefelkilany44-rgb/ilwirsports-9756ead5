/**
 * Regenerating a schedule must not silently destroy the season.
 *
 * `generateFixtures` ended with
 *
 *   // Wipe existing scheduled fixtures (idempotent regenerate).
 *   await supabase.from("league_fixtures").delete().eq("season_id", ...)
 *
 * The comment says "scheduled". The delete had no status filter, so it removed
 * every fixture in the season — played ones, with their scores, included. And
 * `recompute_league_standings` counts only `status='played'`, so the table went
 * to zero with them. The console offered this as a plain always-visible
 * "Generate fixtures" button with no confirmation of any kind: one tap, no
 * undo, a whole season of results gone.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const leagues = read("src/lib/leagues.functions.ts");
const console_ = read("src/routes/leagues.$leagueId.console.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

const body = fnBody(leagues, "generateFixtures");
const sql = read("supabase/migrations/20261101103000_league_staff_fixture_rpc.sql");
const writeRpcBody = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.league_staff_write_fixtures"));

describe("why this matters", () => {
  it("standings are derived only from played fixtures, so deleting them zeroes the table", () => {
    const sql = read("supabase/migrations/20260618005400_e6ddaa28-8ef6-4bbd-95d6-b9220581006e.sql");
    expect(sql).toContain("DELETE FROM public.league_standings WHERE season_id = _season_id");
    expect(sql).toContain("FILTER (WHERE f.status='played')");
  });

  it("the delete is still unscoped — the guard is what makes it safe", () => {
    expect(writeRpcBody).toContain("DELETE FROM public.league_fixtures WHERE season_id = p_season_id;");
    expect(body).toContain("p_replace_played: data.replace_played");
  });
});

describe("generateFixtures", () => {
  it("counts recorded results before touching anything", () => {
    const count = writeRpcBody.indexOf("SELECT count(*)::integer INTO v_played");
    const del = writeRpcBody.indexOf("DELETE FROM public.league_fixtures");
    expect(count).toBeGreaterThan(-1);
    expect(count).toBeLessThan(del);
  });

  it("refuses when results exist and no one confirmed", () => {
    expect(body).toContain("if (played > 0 && !data.replace_played)");
    expect(body).toContain("would erase them and reset the table");
  });

  it("takes the confirmation as an explicit input that defaults to refusing", () => {
    expect(body).toContain("replace_played: z.boolean().default(false)");
  });

  it("leaves the standings recompute to the trigger that already does it", () => {
    const sql = read("supabase/migrations/20260618005400_e6ddaa28-8ef6-4bbd-95d6-b9220581006e.sql");
    expect(sql).toContain("AFTER INSERT OR UPDATE OR DELETE ON public.league_fixtures");
    expect(body).not.toContain('rpc("recompute_league_standings"');
  });

  it("reports how many results it replaced", () => {
    expect(body).toContain("replacedResults: written.data.replaced_results");
  });

  it("rechecks every confirmed team's roster before creating fixtures", () => {
    expect(writeRpcBody).toContain("public.league_team_players");
    expect(body).toContain("validateRosterSize(inputs.data.sport");
    expect(body.indexOf("validateRosterSize(inputs.data.sport")).toBeLessThan(body.indexOf('db.rpc("league_staff_write_fixtures"'));
    expect(writeRpcBody.indexOf("invalid roster size")).toBeLessThan(writeRpcBody.indexOf("DELETE FROM public.league_fixtures"));
  });
});

describe("the console", () => {
  it("counts the results the organizer is about to lose", () => {
    expect(console_).toContain(
      'const playedCount = (fixtures ?? []).filter((f: any) => f.status === "played").length;',
    );
  });

  it("asks before erasing, naming the number and saying it cannot be undone", () => {
    expect(console_).toContain("window.confirm(");
    expect(console_).toContain("resets the standings. This cannot be undone");
  });

  it("does not send the confirmation flag when there is nothing to lose", () => {
    expect(console_).toContain("replace_played: playedCount > 0");
  });

  it("the button changes its name and colour once results exist", () => {
    expect(console_).toContain("Regenerate — erases ${playedCount} result");
    expect(console_).toContain("border-destructive/40");
  });
});
