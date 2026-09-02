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
  it("destructive delete is removed — refusal guard prevents clobbering", () => {
    expect(body).not.toContain('.delete().eq("tournament_id"');
  });

  it("matches carry scores and an MVP that nothing else stores", () => {
    const sql = read("supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql");
    expect(sql).toContain("mvp_user_id uuid references auth.users(id)");
    expect(sql).toContain("completed_at timestamptz");
  });
});

describe("generateBracket", () => {
  it("counts existing matches before doing any creation", () => {
    const count = body.indexOf('{ count: "exact", head: true }');
    expect(count).toBeGreaterThan(-1);
  });

  it("refuses if bracket matches already exist", () => {
    expect(body).toContain("existingCount");
    expect(body).toContain("Bracket already exists for this tournament. Regenerating an existing bracket is not permitted.");
  });

  it("has removed the destructive replace_completed escape hatch", () => {
    expect(body).not.toContain("replace_completed");
  });
});

describe("the tournament page", () => {
  it("blocks regeneration when matches already exist", () => {
    expect(page).toContain("matches && matches.length > 0");
    expect(page).toContain("Bracket has already been generated.");
  });

  it("does not send any replace_completed flag", () => {
    expect(page).not.toContain("replace_completed");
  });
});
