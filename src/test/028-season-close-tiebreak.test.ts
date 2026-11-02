import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  type Chain = { middleware(): Chain; inputValidator(): Chain; handler(fn: unknown): unknown };
  const chain = (): Chain => {
    const result = {
      middleware: () => result,
      inputValidator: () => result,
      handler: (fn: unknown) => fn,
    };
    return result;
  };
  return { createServerFn: () => chain() };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/bell-notification.server", () => ({ createBellNotification: async () => {} }));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: async () => null }));
vi.mock("@/lib/entry-checkout.server", () => ({
  startEntryCheckout: async () => ({}),
  entryTag: () => "tag",
  ENTRY_TAG_LEAGUE: "league",
}));
vi.mock("@/lib/tournaments.functions", () => ({ notifyClubCompetitionPublished: async () => {} }));
vi.mock("@/lib/organizer-capability", () => ({ loadCanOrganize: async () => ({}) }));
vi.mock("@/lib/leagues/lifecycle-create.server", () => ({
  assertMayCreateLeague: async () => {},
  assertMayCreateSeason: async () => {},
  createLeagueWithLifecycleAudit: async () => ({}),
  createSeasonWithLifecycleAudit: async () => ({}),
  defaultTeamLeaguePlayFormat: () => ({}),
  defaultTeamLeagueSportConfig: () => ({}),
}));
vi.mock("@/lib/leagues/season-close-override.server", () => ({
  assertSeasonCloseOverrideStaff: async () => {},
  writeSeasonCloseOverrideAudit: async () => {},
}));
vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => ({
    hasMatches: true,
    endDatePassed: true,
    unplayedFixtures: 0,
    flexUnplayed: 0,
    playedWithoutConfirmedSheet: 0,
    unpaidTeams: 0,
    flexDisputed: 0,
    disputedSheets: [],
  }),
}));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => {} }));

import { runLeagueSeasonClose } from "@/lib/leagues.functions";
import { ORDERING_VERSION, ORDERING_VERSION_V2 } from "@/lib/leagues/standings-order";

type Row = Record<string, unknown>;
const seasonId = "season";
const team = (id: string) => ({
  id,
  name: id,
  captain_user_id: `captain-${id}`,
  status: "confirmed",
  season_id: seasonId,
});
const standing = (id: string, points = 3) => ({
  team_id: id,
  season_id: seasonId,
  points,
  goals_for: 1,
  goals_against: 1,
});
const win = (home: string, away: string) => ({
  season_id: seasonId,
  home_team_id: home,
  away_team_id: away,
  home_score: 1,
  away_score: 0,
  status: "played",
  sheet_status: "confirmed",
});

function fixture(
  options: {
    order?: string[];
    version?: string | null;
    fixtures?: Row[];
    standings?: Row[];
    fixtureError?: boolean;
  } = {},
) {
  const order = options.order ?? ["A", "B", "C"];
  const tables: Record<string, Row[]> = {
    league_seasons: [
      {
        id: seasonId,
        name: "Season",
        status: "active",
        league_id: "league",
        tiebreak_version: options.version === undefined ? ORDERING_VERSION : options.version,
        leagues: { name: "League", organizer_id: "organizer" },
      },
    ],
    qualifier_rules: [{ season_id: seasonId, top_n: 2 }],
    league_standings: options.standings ?? order.map((id) => standing(id)),
    league_fixtures: options.fixtures ?? [win("A", "B"), win("B", "C"), win("C", "A")],
    league_teams: order.map(team),
    tournaments: [],
    tournament_teams: [],
    tournament_registrations: [],
  };
  const writes: Array<{ table: string; values: Row }> = [];
  const selections: Array<{ table: string; columns: string }> = [];
  const supabase = {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      let inserted: Row | undefined;
      const result = () => ({
        data: inserted
          ? [inserted]
          : (tables[table] ?? []).filter((row) => filters.every((fn) => fn(row))),
        error:
          table === "league_fixtures" && options.fixtureError ? { message: "read failed" } : null,
      });
      type Query = {
        select(columns: string): Query;
        eq(key: string, value: unknown): Query;
        insert(values: Row): Query;
        update(values: Row): Query;
        maybeSingle(): Promise<{ data: Row | null; error: { message: string } | null }>;
        single(): Promise<{ data: Row | null; error: { message: string } | null }>;
        then(
          resolve: (value: unknown) => unknown,
          reject: (error: unknown) => unknown,
        ): Promise<unknown>;
      };
      const query: Query = {
        select(columns: string) {
          selections.push({ table, columns });
          return query;
        },
        eq(key: string, value: unknown) {
          filters.push((row) => row[key] === value);
          return query;
        },
        insert(values: Row) {
          writes.push({ table, values });
          inserted = { ...values, id: `${table}-${writes.length}` };
          return query;
        },
        update(values: Row) {
          writes.push({ table, values });
          return query;
        },
        maybeSingle: async () => {
          const r = result();
          return { ...r, data: r.data[0] ?? null };
        },
        single: async () => {
          const r = result();
          return { ...r, data: r.data[0] ?? null };
        },
        then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
          return Promise.resolve(result()).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return { supabase, writes, selections };
}

describe("team season close tie-break safety", () => {
  it.each([
    ["A", "B", "C"],
    ["B", "C", "A"],
    ["C", "A", "B"],
  ])("rejects the A > B > C > A cycle for input %j before writing", async (...order) => {
    const f = fixture({ order });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).rejects.toThrow(/tie|rank|order/i);
    expect(f.writes).toEqual([]);
  });

  it("keeps v1 head-to-head order when it is unambiguous", async () => {
    const f = fixture({
      order: ["C", "B", "A"],
      fixtures: [win("A", "B"), win("A", "C"), win("B", "C")],
    });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).resolves.toMatchObject({ seeded: 2 });
    expect(
      f.writes.filter((w) => w.table === "tournament_teams").map((w) => w.values.name),
    ).toEqual(["A", "B"]);
  });

  it("uses the selected v2 mini-league rather than the cyclic v1 pairwise rule", async () => {
    const f = fixture({
      version: ORDERING_VERSION_V2,
      order: ["A", "B", "C"],
      fixtures: [
        win("A", "B"),
        win("B", "C"),
        win("B", "C"),
        win("C", "A"),
        win("C", "A"),
        win("C", "A"),
      ],
    });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).resolves.toMatchObject({ seeded: 2 });
    expect(
      f.writes.filter((w) => w.table === "tournament_teams").map((w) => w.values.name),
    ).toEqual(["C", "B"]);
    expect(
      f.selections.some(
        (s) => s.table === "league_seasons" && s.columns.includes("tiebreak_version"),
      ),
    ).toBe(true);
  });

  it("rejects a v2 tie needing fair-play data or a staff decision", async () => {
    const f = fixture({
      version: ORDERING_VERSION_V2,
      fixtures: [win("A", "B"), win("B", "C"), win("C", "A")],
    });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).rejects.toThrow(/tie|fair.play|staff/i);
    expect(f.writes).toEqual([]);
  });

  it.each([null, "future-version"])("rejects missing or unknown version %s", async (version) => {
    const f = fixture({
      version,
      standings: [standing("A", 6), standing("B", 3), standing("C", 0)],
    });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).rejects.toThrow(/tie.break/i);
    expect(f.writes).toEqual([]);
  });

  it("does not rank using an empty head-to-head index after a failed fixture read", async () => {
    const f = fixture({ fixtureError: true });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).rejects.toThrow(/fixture/i);
    expect(f.writes).toEqual([]);
  });

  it("does not apply v2 to unconfirmed results that the public table excludes", async () => {
    const f = fixture({
      version: ORDERING_VERSION_V2,
      fixtures: [{ ...win("A", "B"), sheet_status: "disputed" }],
    });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).rejects.toThrow(/confirm/i);
    expect(f.writes).toEqual([]);
  });

  it("does not rank malformed standings", async () => {
    const f = fixture({
      standings: [standing("A"), { ...standing("B"), goals_for: null }, standing("C")],
    });
    await expect(
      runLeagueSeasonClose(f.supabase, { season_id: seasonId }, "organizer"),
    ).rejects.toThrow(/standings/i);
    expect(f.writes).toEqual([]);
  });
});
