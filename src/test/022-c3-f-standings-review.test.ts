/**
 * C3-F (2026-10-25) — behaviour test for admin_standings_review (the gap the coverage table recorded).
 *
 * REAL: the tool handler, compareStandings / buildHeadToHeadIndex (the tie-break order) and
 * readSeasonPlayoffTopN (the qualifier rule). STUBBED: the staff guard and a small query fake that
 * answers the same chains the handler issues. Read-only tool: no write is possible here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const SEASON = "11111111-1111-4111-8111-111111111111";

const h = vi.hoisted(() => ({
  guardOk: true,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  errors: {} as Record<string, { message: string } | null>,
  reads: [] as string[],
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin", "super_admin", "tournament_manager"],
  STAFF_ROLES: ["admin", "super_admin", "moderator", "tournament_manager"],
  requireStaff: async () =>
    h.guardOk ? { ok: true, userId: "staff-1", role: "tournament_manager" } : { ok: false, reason: "forbidden" },
  guardStaffError: () => ({
    isError: true,
    content: [{ type: "text", text: "[forbidden] Competition staff only." }],
  }),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  supabaseServiceRole: () => fakeClient(),
}));

/** Answers the chains the handler and readSeasonPlayoffTopN issue: from().select().eq()[.eq()] then maybeSingle() or await. */
function fakeClient() {
  return {
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      const rows = () => {
        h.reads.push(table);
        return (h.tables[table] ?? []).filter((row) => filters.every(([col, val]) => row[col] === val));
      };
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: unknown) => {
          filters.push([col, val]);
          return chain;
        },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: h.errors[table] ?? null }),
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve({ data: rows(), error: h.errors[table] ?? null }).then(resolve, reject),
      };
      return chain;
    },
  };
}

import tool from "@/lib/mcp/tools/admin-standings-review";

const run = (input: Record<string, unknown>) =>
  (tool as unknown as { handler: (i: unknown, c: unknown) => Promise<any> }).handler(input, {});

const team = (id: string, name: string, status = "confirmed") => ({ id, name, status, season_id: SEASON });
const standing = (teamId: string, points: number, gf: number, ga: number, name: string) => ({
  season_id: SEASON,
  team_id: teamId,
  points,
  won: 0,
  drawn: 0,
  lost: 0,
  goals_for: gf,
  goals_against: ga,
  league_teams: { id: teamId, name },
});

beforeEach(() => {
  h.guardOk = true;
  h.reads.length = 0;
  h.errors = {};
  h.tables = {
    league_seasons: [{ id: SEASON, league_id: "L1", name: "Spring", status: "active", leagues: { name: "Test", sport: "futsal" } }],
    qualifier_rules: [],
    league_teams: [
      team("A", "Alpha"),
      team("B", "Bravo"),
      team("C", "Charlie"),
      team("D", "Delta"),
      team("E", "Echo"),
      team("F", "Foxtrot", "pending_payment"),
    ],
    // Points, then goal difference, then goals scored, then head-to-head.
    league_standings: [
      standing("A", 9, 10, 4, "Alpha"), // GD +6, GF 10
      standing("B", 9, 8, 2, "Bravo"), // GD +6, GF 8
      standing("C", 9, 9, 3, "Charlie"), // GD +6, GF 9
      standing("D", 6, 5, 5, "Delta"), // GD 0, GF 5, beat Echo head-to-head
      standing("E", 6, 5, 5, "Echo"), // GD 0, GF 5
      standing("F", 12, 4, 4, "Foxtrot"), // not confirmed: listed, never a qualifier
    ],
    league_fixtures: [
      { season_id: SEASON, home_team_id: "D", away_team_id: "E", home_score: 2, away_score: 1, status: "played" },
    ],
  };
});

describe("admin_standings_review: the official order and the playoff line", () => {
  it("refuses a caller who is not competition staff and reads nothing", async () => {
    h.guardOk = false;
    const res = await run({ season_id: SEASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[forbidden]");
    expect(h.reads).toHaveLength(0);
  });

  it("returns not_found for a season that does not exist", async () => {
    h.tables.league_seasons = [];
    const res = await run({ season_id: SEASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[not_found]");
  });

  it("orders by points, goal difference, goals scored, then head-to-head", async () => {
    const res = await run({ season_id: SEASON });
    expect(res.isError).toBeUndefined();
    const names = res.structuredContent.standings.map((s: { name: string }) => s.name);
    // Official order is points first (Foxtrot leads on 12), then goal difference, goals scored and
    // head-to-head. Charlie and Bravo share Alpha's points and goal difference; goals scored orders them.
    expect(names).toEqual(["Foxtrot", "Alpha", "Charlie", "Bravo", "Delta", "Echo"]);
  });

  it("marks the top N confirmed teams as qualifiers, using the season's rule (default 8 when no row exists)", async () => {
    const res = await run({ season_id: SEASON });
    expect(res.structuredContent.playoff_top_n).toBe(8);
    const byName = Object.fromEntries(
      res.structuredContent.standings.map((s: { name: string; qualifies_for_playoff: boolean }) => [s.name, s.qualifies_for_playoff]),
    );
    // Five confirmed teams fit inside eight; the unconfirmed leader never qualifies.
    expect(byName).toEqual({
      Foxtrot: false,
      Alpha: true,
      Charlie: true,
      Bravo: true,
      Delta: true,
      Echo: true,
    });
  });

  it("follows a stored qualifier rule: top 2 among confirmed teams, skipping the unconfirmed leader", async () => {
    h.tables.qualifier_rules = [{ season_id: SEASON, top_n: 2 }];
    const res = await run({ season_id: SEASON });
    expect(res.structuredContent.playoff_top_n).toBe(2);
    const qualifiers = res.structuredContent.standings
      .filter((s: { qualifies_for_playoff: boolean }) => s.qualifies_for_playoff)
      .map((s: { name: string }) => s.name);
    expect(qualifiers).toEqual(["Alpha", "Charlie"]);
    expect(res.content[0].text).toContain("Playoff: top 2 confirmed teams");
  });

  it("returns query_failed, not a silent empty qualifier list, when the confirmed-team read fails", async () => {
    h.errors.league_teams = { message: "permission denied for table league_teams" };
    const res = await run({ season_id: SEASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[query_failed]");
  });
});
