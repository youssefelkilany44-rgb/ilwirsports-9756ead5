/**
 * Closing a season must produce a Finals the players can actually open.
 *
 * The Flex close previously seeded qualifiers into a tournament created with
 * `status: "draft"`. The RLS policy on `tournaments` is
 *
 *   USING (review_status = 'approved' AND status <> 'draft')
 *
 * and `tournaments.$tournamentId.tsx` reads with the caller's own client, so a
 * draft Finals was readable by the organizer alone. Every player who had just
 * qualified got a page that threw. Nobody was notified either way.
 *
 * These tests pin the shape of the fix in source, and pin the RLS rule that is
 * the reason the shape matters — if the policy is ever changed, the failure
 * lands here with the explanation attached.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const flex = read("src/lib/flex-leagues.functions.ts");
const team = read("src/lib/leagues.functions.ts");
const teamEngineStart = team.indexOf("export async function runLeagueSeasonClose(");
const teamEngineEnd = team.indexOf("/* --- getMyLeagueRegistration", teamEngineStart);
const teamEngine = team.slice(teamEngineStart, teamEngineEnd);

/** The body of one exported server fn, from its name to the next banner. */
function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

const closeFlex = fnBody(flex, "closeFlexSeason");

describe("the Finals is visible to the players who qualified", () => {
  it("the RLS rule that makes this matter is still in place", () => {
    const policy = read(
      "supabase/migrations/20260620224824_2a05c582-e6fe-407c-a19c-763808ec8c5d.sql",
    );
    expect(policy).toContain("status <> 'draft'::tournament_status");
  });

  it("closeFlexSeason creates the tournament open, not draft", () => {
    const body = closeFlex;
    expect(body).toContain('status: "open"');
    expect(body).not.toContain('status: "draft"');
  });

  it("team-league close is isolated before any playoff or season mutation", () => {
    const pauseAt = teamEngine.indexOf("throwTeamClosePaused();");
    expect(pauseAt).toBeGreaterThan(teamEngine.indexOf("alreadyClosed: true"));
    expect(teamEngine.indexOf(".insert(", pauseAt)).toBeGreaterThan(pauseAt);
    expect(teamEngine.indexOf(".update(", pauseAt)).toBeGreaterThan(pauseAt);
  });

  it("matches how every other tournament is created", () => {
    expect(fnBody(read("src/lib/tournaments.functions.ts"), "createTournament")).toContain(
      'status: "open"',
    );
  });
});

describe("closeFlexSeason is safe to press twice", () => {
  it("returns the existing Finals instead of seeding a second one", () => {
    expect(closeFlex).toContain('.eq("league_season_id", data.season_id)');
    expect(closeFlex).toContain("alreadyClosed: true");
  });

  it("closes the season only after the Finals exists", () => {
    const insertAt = closeFlex.indexOf('.from("tournaments")');
    const closeAt = closeFlex.indexOf('.update({ status: "completed" })');
    expect(insertAt).toBeGreaterThan(-1);
    expect(closeAt).toBeGreaterThan(-1);
    // A failed insert must leave the season open and the close re-runnable.
    expect(closeAt).toBeGreaterThan(insertAt);
  });

  it("team close replay only returns an existing completed playoff", () => {
    expect(teamEngine).toContain('.eq("league_season_id", data.season_id)');
    expect(teamEngine).toContain('status === "completed"');
    expect(teamEngine).toContain("alreadyClosed: true");
  });
});

describe("closing a season tells the people it affects", () => {
  it("flex notifies the seeded players", () => {
    expect(closeFlex).toContain("flex_season_closed");
    expect(closeFlex).toContain("userIds: seededIds");
  });

  it("team-league close pauses before sending playoff notifications", () => {
    const pauseAt = teamEngine.indexOf("throwTeamClosePaused();");
    const notificationAt = teamEngine.indexOf('event: "league_season_closed"');
    expect(pauseAt).toBeGreaterThan(-1);
    expect(notificationAt).toBeGreaterThan(pauseAt);
  });

  it("closeFlexSeason deep-links to a route that exists", () => {
    // Built by a helper, never hand-written -- see flex-links.test.ts.
    expect(closeFlex).toContain("url: seasonFinalsPath(tournament.id as string)");
    expect(read("src/routeTree.gen.ts")).toContain("'/tournaments/$tournamentId'");
  });

  it("Flex close is deduped per season, so a re-close does not page everyone again", () => {
    expect(closeFlex).toContain("dedupeKey: `flex_season_closed:${data.season_id}`");
  });
});

describe("seeding does not issue one query per qualifier", () => {
  it("flex looks the names up in a single batched read", () => {
    expect(closeFlex).toContain('.in("id", seededIds)');
    // The per-player lookup that used to sit inside the seeding loop is gone.
    const loopAt = closeFlex.indexOf("for (const p of seeded)");
    expect(loopAt).toBeGreaterThan(-1);
    expect(closeFlex.slice(loopAt)).not.toContain('.from("profiles")');
  });
});
