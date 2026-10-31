/**
 * 024-E · security finding 2 — league staff may act on the stage they hold.
 *
 * approveRegistration (teams), generateFixtures (fixtures), enterResult (results) and
 * closeLeagueSeason (close) were organizer-only. Each now also accepts a caller for whom
 * the database says is_league_staff(league, stage) is true, checked with the CALLER's
 * client. The organizer keeps the path they had. Anyone else is refused before any write.
 *
 * Honest limit: these mocks prove the server wiring, not SQL authorization. Fixture-stage
 * SQL and RLS are exercised separately in league-staff-fixtures-rpc.pglite.test.ts.
 * Other stage writes still require their own database-level repair.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const kit = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  type Filter = (r: Row) => boolean;
  const writes: Array<{ table: string; op: string; values?: unknown }> = [];

  /** Chainable query. Reads record nothing here; writes are recorded in `writes`. */
  function makeQuery(table: string, rows: Row[], onRead: () => void) {
    const filters: Filter[] = [];
    let selected = "";
    let pendingWrite: { op: string; values?: unknown } | null = null;
    const matching = () => rows.filter((r) => filters.every((f) => f(r)));
    const b: any = {
      select: (columns: string) => { selected = columns; return b; },
      eq: (k: string, v: unknown) => {
        filters.push((r) => r[k] === v);
        return b;
      },
      in: (k: string, vs: unknown[]) => {
        filters.push((r) => vs.includes(r[k]));
        return b;
      },
      order: () => b,
      insert: (values: unknown) => {
        pendingWrite = { op: "insert", values };
        writes.push({ table, op: "insert", values });
        return b;
      },
      update: (values: unknown) => {
        pendingWrite = { op: "update", values };
        writes.push({ table, op: "update", values });
        return b;
      },
      delete: () => {
        pendingWrite = { op: "delete" };
        writes.push({ table, op: "delete" });
        return b;
      },
      single: async () => {
        onRead();
        const row = matching()[0];
        return row ? { data: row, error: null } : { data: null, error: { message: "no rows" } };
      },
      maybeSingle: async () => {
        onRead();
        if (table === "league_seasons" && selected === "tiebreak_version" && state.versionError) {
          return { data: null, error: state.versionError };
        }
        if (pendingWrite && state.blockWrites) return { data: null, error: null };
        return { data: matching()[0] ?? null, error: null };
      },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
        if (!pendingWrite) onRead();
        const rows = pendingWrite && state.blockWrites ? [] : matching();
        return Promise.resolve({ data: rows, error: null, count: null }).then(resolve, reject);
      },
    };
    return b;
  }

  const notifications: unknown[] = [];
  const overrideAudits: unknown[] = [];
  /** When true, a write returns no rows, as a row-level-security refusal does (no error, zero rows). */
  const state: { blockWrites: boolean; versionError: { code: string; message: string } | null } = {
    blockWrites: false,
    versionError: null,
  };

  // The service client that season-close readiness reads through. Its world is separate from the caller's.
  const adminReads: string[] = [];
  const adminWorld: { tables: Record<string, Row[]>; rpcs: Record<string, unknown> } = {
    tables: {},
    rpcs: {},
  };
  const adminClient: any = {
    from: (table: string) =>
      makeQuery(table, adminWorld.tables[table] ?? [], () => adminReads.push(table)),
    rpc: async (name: string) => {
      adminReads.push(`rpc:${name}`);
      return { data: adminWorld.rpcs[name] ?? [], error: null };
    },
  };
  return { writes, makeQuery, notifications, overrideAudits, adminReads, adminWorld, adminClient, state };
});

vi.mock("@tanstack/react-start", () => {
  const chain = (): any => {
    const c: any = {
      middleware: () => c,
      inputValidator: () => c,
      handler: (fn: unknown) => fn,
    };
    return c;
  };
  return { createServerFn: () => chain() };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: kit.adminClient }));
vi.mock("@/lib/bell-notification.server", () => ({
  createBellNotification: async (args: unknown) => {
    kit.notifications.push(args);
  },
}));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: async () => null }));
vi.mock("@/lib/entry-checkout.server", () => ({
  startEntryCheckout: async () => ({}),
  entryTag: () => "tag",
  ENTRY_TAG_LEAGUE: "league",
}));
vi.mock("@/lib/tournaments.functions", () => ({ notifyClubCompetitionPublished: async () => {} }));
vi.mock("@/lib/organizer-capability", () => ({
  loadCanOrganize: async () => ({ isAdmin: false }),
}));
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
  writeSeasonCloseOverrideAudit: async (audit: unknown) => { kit.overrideAudits.push(audit); },
}));

import {
  approveRegistration,
  closeLeagueSeason,
  enterResult,
  generateFixtures,
  runLeagueSeasonClose,
} from "@/lib/leagues.functions";

const SEASON = "5e000000-0000-4000-8000-000000000001";
const LEAGUE = "1e000000-0000-4000-8000-000000000001";
const OTHER_LEAGUE = "1e000000-0000-4000-8000-000000000002";
const TEAM = "7e000000-0000-4000-8000-000000000001";
const FIXTURE = "f1000000-0000-4000-8000-000000000001";
const ORGANIZER = "00000000-0000-4000-8000-0000000000a1";
const STAFF = "00000000-0000-4000-8000-0000000000b1";
const STRANGER = "00000000-0000-4000-8000-0000000000e1";
const ADMIN = "00000000-0000-4000-8000-0000000000c1";
const CAPTAIN = "00000000-0000-4000-8000-0000000000d1";
const CAPTAIN_TEAM_ID = TEAM;

type World = {
  tables: Record<string, Array<Record<string, unknown>>>;
  roles: Record<string, string[]>;
  grants: Record<string, Record<string, string[]>>;
};

let world: World;
let reads: string[];

function baseWorld(): World {
  const league = {
    id: LEAGUE,
    organizer_id: ORGANIZER,
    organizer_user_id: null,
    sport: "football",
  };
  const season = {
    id: SEASON,
    league_id: LEAGUE,
    name: "Season 1",
    status: "open",
    tiebreak_version: "v1-pts-gd-gs-h2h",
    entry_fee_cents: 0,
    ends_at: "2026-01-01T00:00:00.000Z",
    leagues: { name: "League", club_id: null, organizer_id: ORGANIZER },
  };
  return {
    tables: {
      league_seasons: [season],
      leagues: [league],
      league_teams: [
        {
          id: TEAM,
          season_id: SEASON,
          captain_user_id: CAPTAIN,
          status: "pending_payment",
          amount_cents: 0,
          name: "Team A",
        },
      ],
      league_fixtures: [
        {
          id: FIXTURE,
          season_id: SEASON,
          home_team_id: TEAM,
          away_team_id: CAPTAIN_TEAM_ID,
          status: "scheduled",
          round: 1,
        },
      ],
      league_standings: [],
      tournaments: [],
      qualifier_rules: [],
    },
    roles: {},
    grants: {},
  };
}

function callerFor(who: string) {
  const client: any = {
    from: (table: string) =>
      kit.makeQuery(table, world.tables[table] ?? [], () => reads.push(table)),
    rpc: async (name: string, args: Record<string, unknown> = {}) => {
      reads.push(`rpc:${name}`);
      if (name === "has_role") {
        return { data: (world.roles[who] ?? []).includes(String(args._role)), error: null };
      }
      if (name === "is_league_staff") {
        const stages = world.grants[who]?.[String(args.p_league_id)] ?? [];
        return { data: stages.includes(String(args.p_stage)), error: null };
      }
      if (name === "league_staff_fixture_inputs" || name === "league_staff_write_fixtures") {
        const permitted = who === ORGANIZER ||
          (world.grants[who]?.[LEAGUE] ?? []).includes("fixtures");
        if (!permitted || args.p_season_id !== SEASON) return { data: null, error: { message: "Forbidden" } };
        if (name === "league_staff_write_fixtures") {
          return { data: { ok: true, count: (args.p_fixtures as unknown[]).length, replaced_results: 0 }, error: null };
        }
        return {
          data: {
            sport: world.tables.leagues[0]?.sport ?? null,
            played_count: (world.tables.league_fixtures ?? []).filter((f) => f.status === "played").length,
            teams: (world.tables.league_teams ?? []).filter((t) => t.status === "confirmed").map((t) => ({
              id: t.id,
              roster_count: (world.tables.league_team_players ?? []).filter((p) => p.team_id === t.id).length,
            })),
          },
          error: null,
        };
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
  };
  return client;
}

const ctxFor = (who: string) => ({ supabase: callerFor(who), userId: who });
const writesTo = (table: string) => kit.writes.filter((w) => w.table === table);

/** A season whose matches are all played and signed, with its end date passed: the readiness gate passes. */
function readyAdminWorld() {
  kit.adminWorld.tables = {
    league_seasons: [{ id: SEASON, ends_at: "2026-01-01T00:00:00.000Z" }],
    league_fixtures: [
      {
        id: FIXTURE,
        season_id: SEASON,
        round: 1,
        status: "played",
        sheet_status: "confirmed",
        sheet_dispute_note: null,
      },
    ],
    flex_matches: [],
  };
  kit.adminWorld.rpcs = {};
}

beforeEach(() => {
  world = baseWorld();
  reads = [];
  kit.writes.length = 0;
  kit.notifications.length = 0;
  kit.overrideAudits.length = 0;
  kit.adminReads.length = 0;
  kit.state.blockWrites = false;
  kit.state.versionError = null;
  readyAdminWorld();
});

describe("approveRegistration — stage teams", () => {
  it("lets league staff holding teams confirm a registration", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["teams"] };
    await expect(
      approveRegistration({ data: { team_id: TEAM }, context: ctxFor(STAFF) } as any),
    ).resolves.toEqual({ ok: true });
    expect(writesTo("league_teams")).toHaveLength(1);
    expect(writesTo("league_teams")[0].values).toMatchObject({ status: "confirmed" });
  });

  it("refuses staff who hold only another stage, before any write", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["fixtures", "results"] };
    await expect(
      approveRegistration({ data: { team_id: TEAM }, context: ctxFor(STAFF) } as any),
    ).rejects.toThrow("Forbidden");
    expect(kit.writes).toEqual([]);
  });

  it("refuses staff whose teams grant is for a different league", async () => {
    world.grants[STAFF] = { [OTHER_LEAGUE]: ["teams"] };
    await expect(
      approveRegistration({ data: { team_id: TEAM }, context: ctxFor(STAFF) } as any),
    ).rejects.toThrow("Forbidden");
    expect(kit.writes).toEqual([]);
  });

  it("refuses a stranger, and keeps the organizer's path", async () => {
    await expect(
      approveRegistration({ data: { team_id: TEAM }, context: ctxFor(STRANGER) } as any),
    ).rejects.toThrow("Forbidden");
    expect(kit.writes).toEqual([]);
    await expect(
      approveRegistration({ data: { team_id: TEAM }, context: ctxFor(ORGANIZER) } as any),
    ).resolves.toEqual({ ok: true });
  });
});

describe("generateFixtures — stage fixtures", () => {
  it("lets league staff holding fixtures reach the schedule engine", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["fixtures"] };
    // One confirmed team is not enough to schedule. Reaching that sentence proves the guard let the
    // caller through, and it writes nothing.
    world.tables.league_teams = [
      { id: TEAM, season_id: SEASON, status: "confirmed", created_at: "t" },
    ];
    await expect(
      generateFixtures({
        data: { season_id: SEASON, replace_played: false },
        context: ctxFor(STAFF),
      } as any),
    ).rejects.toThrow("Need at least 2 confirmed teams");
    expect(kit.writes).toEqual([]);
  });

  it("refuses staff holding only results", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["results"] };
    await expect(
      generateFixtures({
        data: { season_id: SEASON, replace_played: false },
        context: ctxFor(STAFF),
      } as any),
    ).rejects.toThrow("Forbidden");
    expect(kit.writes).toEqual([]);
  });

  it("refuses a stranger before the schedule is read or deleted", async () => {
    await expect(
      generateFixtures({
        data: { season_id: SEASON, replace_played: false },
        context: ctxFor(STRANGER),
      } as any),
    ).rejects.toThrow("Forbidden");
    expect(reads.filter((r) => r === "league_fixtures")).toEqual([]);
    expect(kit.writes).toEqual([]);
  });

  it("uses the scoped inputs and atomic write for an authorized fixture grant", async () => {
    const secondTeam = "7e000000-0000-4000-8000-000000000002";
    world.grants[STAFF] = { [LEAGUE]: ["fixtures"] };
    world.tables.leagues[0].sport = "padel";
    world.tables.league_teams = [
      { id: TEAM, season_id: SEASON, status: "confirmed" },
      { id: secondTeam, season_id: SEASON, status: "confirmed" },
    ];
    world.tables.league_team_players = [
      { team_id: TEAM }, { team_id: TEAM }, { team_id: secondTeam }, { team_id: secondTeam },
    ];
    await expect(generateFixtures({
      data: { season_id: SEASON, replace_played: false }, context: ctxFor(STAFF),
    } as any)).resolves.toEqual({ count: 2, replacedResults: 0 });
    expect(reads).toContain("rpc:league_staff_fixture_inputs");
    expect(reads).toContain("rpc:league_staff_write_fixtures");
    expect(writesTo("league_fixtures")).toHaveLength(0);
  });
});

describe("enterResult — stage results", () => {
  it("lets league staff holding results record a score", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["results"] };
    await expect(
      enterResult({
        data: { fixture_id: FIXTURE, home_score: 2, away_score: 1 },
        context: ctxFor(STAFF),
      } as any),
    ).resolves.toEqual({ ok: true });
    expect(writesTo("league_fixtures")).toHaveLength(1);
    expect(writesTo("league_fixtures")[0].values).toMatchObject({
      home_score: 2,
      away_score: 1,
      status: "played",
    });
  });

  it("refuses staff holding only the teams stage, before any score write", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["teams"] };
    await expect(
      enterResult({
        data: { fixture_id: FIXTURE, home_score: 2, away_score: 1 },
        context: ctxFor(STAFF),
      } as any),
    ).rejects.toThrow("Forbidden");
    expect(kit.writes).toEqual([]);
  });

  it("refuses a stranger, and writes nothing", async () => {
    await expect(
      enterResult({
        data: { fixture_id: FIXTURE, home_score: 2, away_score: 1 },
        context: ctxFor(STRANGER),
      } as any),
    ).rejects.toThrow("Forbidden");
    expect(kit.writes).toEqual([]);
  });

  it("reports a score the database did not save, instead of reporting it saved", async () => {
    // A row-level-security refusal on UPDATE is zero rows, not an error. Without a row check the staff
    // member would see "ok" for a score that was never written.
    world.grants[STAFF] = { [LEAGUE]: ["results"] };
    kit.state.blockWrites = true;
    await expect(
      enterResult({
        data: { fixture_id: FIXTURE, home_score: 2, away_score: 1 },
        context: ctxFor(STAFF),
      } as any),
    ).rejects.toThrow("The score was not saved");
  });

  it("the organizer's score still saves, and reports success", async () => {
    await expect(
      enterResult({
        data: { fixture_id: FIXTURE, home_score: 2, away_score: 1 },
        context: ctxFor(ORGANIZER),
      } as any),
    ).resolves.toEqual({ ok: true });
    expect(writesTo("league_fixtures")).toHaveLength(1);
  });
});

describe("closeLeagueSeason — stage close", () => {
  it("lets league staff holding close reach the close engine", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["close"] };
    // The engine's next read is the standings. An empty table is its own sentence, so this proves the
    // guard passed and the engine ran, without a close being written.
    await expect(
      closeLeagueSeason({ data: { season_id: SEASON }, context: ctxFor(STAFF) } as any),
    ).rejects.toThrow("No standings yet");
    expect(reads).toContain("league_standings");
    expect(kit.writes).toEqual([]);
  });

  it("refuses staff holding only fixtures, before the engine reads anything", async () => {
    world.grants[STAFF] = { [LEAGUE]: ["fixtures"] };
    await expect(
      closeLeagueSeason({ data: { season_id: SEASON }, context: ctxFor(STAFF) } as any),
    ).rejects.toThrow("Forbidden");
    expect(reads).not.toContain("league_standings");
    expect(kit.writes).toEqual([]);
  });

  it("refuses a stranger, and an admin-free caller reads nothing of the engine", async () => {
    await expect(
      closeLeagueSeason({ data: { season_id: SEASON }, context: ctxFor(STRANGER) } as any),
    ).rejects.toThrow("Forbidden");
    expect(reads).not.toContain("league_standings");
    expect(kit.writes).toEqual([]);
  });

  it("keeps the ILWIR admin path it already had", async () => {
    world.roles[ADMIN] = ["admin"];
    await expect(
      closeLeagueSeason({ data: { season_id: SEASON }, context: ctxFor(ADMIN) } as any),
    ).rejects.toThrow("No standings yet");
  });
});

describe("team close with unresolved v2 standings", () => {
  function tiedSeason(version: string) {
    const secondTeam = "7e000000-0000-4000-8000-000000000002";
    world.tables.league_seasons[0].tiebreak_version = version;
    world.tables.league_teams = [
      { id: TEAM, season_id: SEASON, status: "confirmed", name: "Alpha", captain_user_id: CAPTAIN },
      { id: secondTeam, season_id: SEASON, status: "confirmed", name: "Bravo", captain_user_id: STAFF },
    ];
    world.tables.league_standings = [TEAM, secondTeam].map((team_id) => ({
      team_id, season_id: SEASON, points: 3, goals_for: 1, goals_against: 1,
    }));
    world.tables.league_fixtures = [{
      id: FIXTURE, season_id: SEASON, status: "played", sheet_status: "confirmed",
      home_team_id: TEAM, away_team_id: secondTeam, home_score: 1, away_score: 1,
    }];
  }

  it.each([ORGANIZER, null])("refuses unresolved v2 ties before the %s close writes a playoff", async (actor) => {
    tiedSeason("v2-pts-gd-gs-h2h-fairplay");
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), { season_id: SEASON }, actor)).rejects.toThrow(/staff decision/i);
    expect(kit.writes).toEqual([]);
  });

  it("keeps the v1 close on its existing comparator path", async () => {
    tiedSeason("v1-pts-gd-gs-h2h");
    // The stubbed insert intentionally returns no row; reaching it proves v1 was not blocked.
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), { season_id: SEASON }, ORGANIZER)).rejects.toThrow();
    expect(writesTo("tournaments")).toHaveLength(1);
  });

  it("continues a v2 close when confirmed head-to-head resolves the tie", async () => {
    tiedSeason("v2-pts-gd-gs-h2h-fairplay");
    world.tables.league_fixtures[0].home_score = 2;
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), { season_id: SEASON }, ORGANIZER)).rejects.toThrow();
    expect(writesTo("tournaments")).toHaveLength(1);
  });

  it("does not use an unconfirmed result as a v2 tie-break", async () => {
    tiedSeason("v2-pts-gd-gs-h2h-fairplay");
    world.tables.league_fixtures[0].home_score = 2;
    world.tables.league_fixtures[0].sheet_status = "disputed";
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), { season_id: SEASON }, ORGANIZER)).rejects.toThrow(/staff decision/i);
    expect(writesTo("tournaments")).toHaveLength(0);
  });

  it("retains v1 when the version column is absent on a pre-v2 database", async () => {
    tiedSeason("v1-pts-gd-gs-h2h");
    kit.state.versionError = { code: "42703", message: "column tiebreak_version does not exist" };
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), { season_id: SEASON }, ORGANIZER)).rejects.toThrow();
    expect(writesTo("tournaments")).toHaveLength(1);
  });

  it("refuses a rule read failure that does not establish a pre-v2 schema", async () => {
    tiedSeason("v1-pts-gd-gs-h2h");
    kit.state.versionError = { code: "42501", message: "permission denied" };
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), { season_id: SEASON }, ORGANIZER)).rejects.toThrow(/tie-break rule could not be verified/i);
    expect(writesTo("tournaments")).toHaveLength(0);
  });

  it("does not audit a disputed override when a v2 tie blocks the close", async () => {
    tiedSeason("v2-pts-gd-gs-h2h-fairplay");
    kit.adminWorld.tables.league_fixtures[0].sheet_status = "disputed";
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), {
      season_id: SEASON, override: { reason: "Reviewed disputed sheet" },
    }, ORGANIZER)).rejects.toThrow(/staff decision/i);
    expect(kit.overrideAudits).toHaveLength(0);
    expect(writesTo("tournaments")).toHaveLength(0);
  });

  it("keeps the required override audit before attempting a v1 playoff", async () => {
    tiedSeason("v1-pts-gd-gs-h2h");
    kit.adminWorld.tables.league_fixtures[0].sheet_status = "disputed";
    await expect(runLeagueSeasonClose(callerFor(ORGANIZER), {
      season_id: SEASON, override: { reason: "Reviewed disputed sheet" },
    }, ORGANIZER)).rejects.toThrow();
    expect(kit.overrideAudits).toHaveLength(1);
    expect(writesTo("tournaments")).toHaveLength(1);
  });
});
