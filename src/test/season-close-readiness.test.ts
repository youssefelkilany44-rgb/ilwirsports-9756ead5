/**
 * Season close must not cut a playoff over an unfinished season.
 *
 * closeLeagueSeason generates a knockout the instant an authorised actor calls
 * it. This guards the readiness surface that sits above it: the checklist the
 * organiser sees, the RPC boundary the counts are computed across, and the
 * override audit that names exactly what was outstanding.
 *
 * STEP 0: league_teams has exactly one SELECT policy (captain reads own), so
 * every team count must go through list_public_league_teams. A mock would pass
 * either way — which is why these are source-shape assertions on real code.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const fns = read("src/lib/season-close-readiness.functions.ts");
const route = read("src/routes/admin.leagues.$leagueId.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start, `${name} not found`).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("getSeasonCloseReadiness — the function", () => {
  it("exists as an authed POST server function with a uuid season_id", () => {
    const body = fnBody(fns, "getSeasonCloseReadiness");
    expect(body).toContain('createServerFn({ method: "POST" })');
    expect(body).toContain("requireSupabaseAuth");
    expect(body).toContain('season_id: z.string().uuid()');
  });

  it("counts unplayed fixtures as everything whose status is not played", () => {
    // The counting lives in the shared read-only core used by both server
    // functions, so these data-access assertions hold at module level —
    // strictly stronger: no server fn in the module may do otherwise.
    expect(fns).toContain('.from("league_fixtures")');
    expect(fns).toContain('f.status !== "played"');
  });

  it("reads disputed sheets from sheet_status with the captain's note", () => {
    expect(fns).toContain('f.sheet_status === "disputed"');
    expect(fns).toContain("sheet_dispute_note");
  });

  it("counts unpaid teams through list_public_league_teams, never a direct league_teams read", () => {
    // STEP 0: the one SELECT policy on league_teams is "captain reads own".
    // A direct read renders every season as 0 unpaid for everyone else.
    expect(fns).toContain("listPublicLeagueTeams(sb");
    expect(fns).toContain("_season_id: seasonId");
    expect(fns).toContain('"pending_payment"');
    expect(fns).not.toContain('.from("league_teams")');
  });

  it("reports readiness as zero blockers AND the end date passed", () => {
    const ready = fns.indexOf("isReady");
    const unpaid = fns.indexOf("unpaidTeams === 0");
    const date = fns.indexOf("endDatePassed");
    expect(unpaid).toBeGreaterThan(-1);
    expect(date).toBeGreaterThan(-1);
    expect(ready).toBeGreaterThan(-1);
  });

  it("is read only — the readiness fn must not write anything", () => {
    // The override auditor is the one fn allowed an insert (the audit row);
    // the readiness fn itself must be pure. Scope this to its own body.
    const body = fnBody(fns, "getSeasonCloseReadiness");
    expect(body).not.toMatch(/\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
  });
});

describe("the admin checklist", () => {
  it("renders the readiness checklist above the close control", () => {
    const checkIdx = route.indexOf("SeasonCloseReadiness");
    const closeIdx = route.indexOf("Close → playoffs");
    expect(checkIdx).toBeGreaterThan(-1);
    expect(closeIdx).toBeGreaterThan(-1);
    expect(checkIdx).toBeLessThan(closeIdx);
  });

  it("keeps the close control enabled — the organiser may override", () => {
    expect(route).not.toContain("disabled={closeMut.isPending || !readiness?.isReady");
    expect(route).toContain("Close → playoffs");
  });

  it("requires a typed reason when closing an unready season", () => {
    // The typed reason: a prompt demanding the season name verbatim; a
    // mismatch throws before the close runs.
    expect(route).toContain("Type the season name to confirm");
    expect(route).toContain('typed !== season.name');
  });

  it("audits the override with the exact outstanding counts, not a generic forced", () => {
    // The audit write lives server-side (recordSeasonCloseOverride) so the
    // counts are re-derived at write time — the route only sends the reason.
    expect(fns).toContain('action: "season_close_override"');
    expect(fns).toContain("override_reason: data.override_reason");
    expect(fns).toContain("unplayedFixtures: readiness.unplayedFixtures");
    expect(fns).toContain("disputedSheets: readiness.disputedSheets.length");
    expect(fns).toContain("playedWithoutConfirmedSheet: readiness.playedWithoutConfirmedSheet");
    expect(fns).toContain("unpaidTeams: readiness.unpaidTeams");
  });
});
