/**
 * Regenerating a bracket must not silently destroy the tournament.
 *
 * `generateBracket` opened with an unconditional
 *
 *   await supabase.from("tournament_matches").delete().eq("tournament_id", ...)
 *
 * which takes every match in the tournament — scores, MVP votes, and the
 * `next_match_id` progression chain that makes the knockout a knockout.
 *
 * The console only offers the button while `status === "open"`, and
 * generateBracket itself flips the tournament to "live", so the UI mostly
 * hides it after the first press. But the button is not the boundary: this is
 * a POST server fn, callable at will by the tournament's creator or by any
 * owner/admin of its club, and a Finals seeded from a season close arrives
 * `open` with real teams already in it. The guard belongs on the server.
 *
 * Same defect, same shape, same session as the league one — see
 * league-fixture-regeneration.test.ts.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const tournaments = read("src/lib/tournaments.functions.ts");
const page = read("src/routes/tournaments.$tournamentId.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

const body = fnBody(tournaments, "generateBracket");

describe("what is at stake", () => {
  it("the delete still takes the whole bracket — the guard is what makes it safe", () => {
    expect(body).toContain(
      'from("tournament_matches").delete().eq("tournament_id", data.tournament_id)',
    );
  });

  it("matches carry scores and an MVP that nothing else stores", () => {
    const sql = read("supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql");
    expect(sql).toContain("mvp_user_id uuid references auth.users(id)");
    expect(sql).toContain("completed_at timestamptz");
  });
});

describe("generateBracket", () => {
  it("counts played matches before deleting anything", () => {
    const count = body.indexOf('{ count: "exact", head: true }');
    const del = body.indexOf(".delete()");
    expect(count).toBeGreaterThan(-1);
    expect(count).toBeLessThan(del);
  });

  it("counts a score entered but not yet marked complete as a result too", () => {
    expect(body).toContain('.or("completed_at.not.is.null,home_score.not.is.null")');
  });

  it("refuses unless the caller explicitly confirmed", () => {
    expect(body).toContain("if (completed > 0 && !data.replace_completed)");
    expect(body).toContain("would erase them and restart the tournament");
  });

  it("the confirmation defaults to refusing", () => {
    expect(body).toContain("replace_completed: z.boolean().default(false)");
  });

  it("reports how many results it replaced", () => {
    expect(body).toContain("replacedCompleted: completed");
  });
});

describe("the tournament page", () => {
  it("counts the matches the host is about to lose", () => {
    expect(page).toContain("(m: any) => m.completed_at || m.home_score != null");
  });

  it("asks first, naming the number and saying it cannot be undone", () => {
    expect(page).toContain("window.confirm(");
    expect(page).toContain("restarts the tournament. This cannot be undone");
  });

  it("does not send the confirmation flag when there is nothing to lose", () => {
    expect(page).toContain("replace_completed: playedMatches > 0");
  });

  it("reads the columns the count depends on", () => {
    expect(page).toContain("home_score, away_score, completed_at");
  });
});
