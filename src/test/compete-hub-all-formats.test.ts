/**
 * The Compete hub advertised three products and could only see one.
 *
 * `leagues.format` discriminates the two products sharing the `leagues` table,
 * and three separate surfaces read it as though only the flex values existed:
 *
 *   · getHomeCompeteCounts counted flex seasons only, while the card it feeds
 *     names "Flex League · Team Leagues · Tournaments" in its own footer. Its
 *     zero-state fires on `total === 0`, so a member opening Home during a live
 *     Team League season read "New ladders dropping soon".
 *   · /compete filtered its season list to flex_singles/flex_doubles, so a team
 *     season OPEN FOR REGISTRATION never appeared under "Open to join" on the
 *     one page named /compete.
 *   · getMyCompeteSnapshot read flex_players and nothing else, so a captain
 *     with a paid squad and a fixture on Saturday was told "You're not in a
 *     division yet".
 *
 * Same defect three times: the value was there, and half of it was never read.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { leagueFormatShort, leagueTier } from "@/lib/competition-format";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const compete = read("src/routes/compete.tsx");
const leaguesFns = read("src/lib/leagues.functions.ts");
const flexFns = read("src/lib/flex-leagues.functions.ts");
const tournaments = read("src/routes/tournaments.index.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start, `${name} not found`).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("the Home card counts what it advertises", () => {
  const body = fnBody(leaguesFns, "getHomeCompeteCounts");

  it("no longer drops every season that is not a flex ladder", () => {
    expect(body).not.toContain('["flex_singles", "flex_doubles"].includes');
  });

  it("counts tournaments as well as league seasons", () => {
    expect(body).toContain('.from("league_seasons")');
    expect(body).toContain('.from("tournaments")');
  });

  it("maps the two status vocabularies onto one pair of numbers", () => {
    // A season is `active` where a tournament is `live`. Counting only one
    // spelling would silently halve the live number.
    expect(body).toContain('.in("status", ["open", "active"])');
    expect(body).toContain('.in("status", ["open", "live"])');
    expect(body).toContain('s.status === "active"');
    expect(body).toContain('t.status === "live"');
  });

  it("keeps total consistent with the two counts it returns", () => {
    // The card's "New ladders dropping soon" branch is `total === 0`. If total
    // could ever be 0 while liveCount > 0, the zero-state would fire over a
    // running season — which is the whole bug.
    expect(body).toContain("total: liveCount + openCount");
  });

  it("still returns counts only, never rows", () => {
    // The reason this is a bearer-authenticated server fn at all: both tables
    // are projected down to the two columns the arithmetic needs, and the
    // handler returns three integers.
    const selects = body.match(/\.select\([^)]*\)/g) ?? [];
    expect(selects.length).toBe(2);
    for (const s of selects) expect(s).toBe('.select("id, status")');
    expect(body).toContain("return { liveCount, openCount, total: liveCount + openCount };");
  });
});

describe("the /compete listing shows every season", () => {
  it("has no flex-only filter left", () => {
    expect(compete).not.toContain('["flex_singles", "flex_doubles"].includes');
    expect(compete).not.toContain("flexSeasons");
  });

  it("counts teams for a team season and players for a ladder", () => {
    // Two products, two tables. Counting only flex_players would render every
    // team season as "0 players", which reads as nobody signed up.
    // Player rows now come through the server-side public projection rather
    // than a browser read of the private flex_players table.
    expect(compete).toContain('import { getPublicFlexPlayers } from "@/lib/public-flex-players"');
    expect(compete).toContain("fetchPublicFlexPlayers({ data: { seasonId } })");
    expect(compete).toContain('leagueTier(s.league?.format) === "team"');
  });

  it("counts teams through the RPC, because the table is captain-only", () => {
    // `league_teams` SELECT is `captain_user_id = auth.uid()` since
    // 20260720170000. A direct count would return the viewer's own teams and
    // nothing else — a 12-team season showing "0 teams" to everyone. Green
    // unit tests cannot catch this; only the policy can.
    expect(compete).not.toContain('.from("league_teams")');
    expect(compete).toContain('.rpc("list_public_league_teams"');
  });

  it("says the right noun for what it counted", () => {
    expect(compete).toContain('const entrantNoun = tier === "team" ? "team" : "player"');
  });

  it("no longer labels every row Singles or Doubles", () => {
    // The old ternary funnelled every non-flex_doubles value to "Singles", so
    // a team season would have announced itself as "Football · Singles".
    expect(compete).not.toContain('r.league_format === "flex_doubles" ? "Doubles" : "Singles"');
    expect(compete).toContain("leagueFormatShort(r.league_format)");
  });

  it("busts the cached flex-only payload", () => {
    // The row shape changed (player_count → entrant_count). A cached page
    // would otherwise rehydrate rows whose count field no longer exists.
    expect(compete).not.toContain('queryKey: ["compete-flex-hub"]');
  });
});

describe("the label helper the card now uses", () => {
  it("names a team season a team season", () => {
    expect(leagueFormatShort("team")).toBe("Team");
    expect(leagueTier("team")).toBe("team");
  });

  it("still names both ladder variants correctly", () => {
    expect(leagueFormatShort("flex_singles")).toBe("Singles");
    expect(leagueFormatShort("flex_doubles")).toBe("Doubles");
    expect(leagueTier("flex_doubles")).toBe("flex");
  });

  it("does not leak a raw enum for a format this build has not met", () => {
    expect(leagueFormatShort("some_future_format")).toBe("League");
  });
});

describe("a Team League player is not told they have not started", () => {
  const body = fnBody(flexFns, "getMyCompeteSnapshot");

  it("reads the roster table, not only flex_players", () => {
    expect(body).toContain('.from("league_team_players")');
    expect(body).toContain('.eq("user_id", userId)');
  });

  it("never reads league_teams directly, which only a captain may select", () => {
    // Most of a squad is not the captain. Embedding that table would have
    // made the whole fix work for captains only.
    expect(body).not.toContain('.from("league_teams")');
    expect(body).toContain('.rpc("list_public_league_teams"');
  });

  it("resolves the opponent's name through the same RPC, not an embed", () => {
    // `home:home_team_id(name)` is an embed of league_teams and hits the same
    // policy, so the opponent would have been null for everyone but a captain.
    expect(body).not.toContain("home:home_team_id(name)");
    expect(body).toContain("opponentTeamId");
  });

  it("uses the same open/active window as the flex arm", () => {
    // Both halves of the hub must agree about which seasons are still running,
    // or a closed season would keep presenting itself as a commitment.
    expect(body).toContain('.in("status", ["open", "active"])');
  });

  it("returns the team and its next fixture", () => {
    expect(body).toContain("myTeam,");
    expect(body).toContain("nextFixture,");
    expect(body).toContain('.from("league_fixtures")');
  });

  it("excludes fixtures already played", () => {
    expect(body).toContain('.neq("status", "played")');
  });

  it("matches the fixture on either side of the tie", () => {
    expect(body).toContain("home_team_id.eq.");
    expect(body).toContain("away_team_id.eq.");
  });

  it("gates the empty state on BOTH arms", () => {
    // This is the line that showed "You're not in a division yet" to a captain
    // holding a paid entry.
    expect(compete).toContain("!snapshot?.myPlayer && !snapshot?.myTeam");
  });

  it("does not build a Team HQ link out of an empty league id", () => {
    // The rail routes to /leagues/$leagueId/team/$teamId. A season whose
    // league join came back empty would produce /leagues//team/... — a 404
    // dressed up as a working card.
    expect(compete).toContain("{snapshot?.myTeam?.leagueId && (");
  });

  it("says TBC rather than leaving the opponent blank", () => {
    // An unscheduled round genuinely has no opponent row yet; a blank line
    // reads as data that failed to load.
    expect(compete).toContain('snapshot.nextFixture.opponent_name ?? "TBC"');
  });
});

describe("the tournament list says when a tournament is", () => {
  it("renders starts_at, which it was already selecting", () => {
    expect(tournaments).toContain('.select("id, name, status, format, starts_at');
    expect(tournaments).toContain("t.starts_at");
  });

  it("names the missing case instead of rendering an empty line", () => {
    expect(tournaments).toContain("Date to be announced");
  });
});
