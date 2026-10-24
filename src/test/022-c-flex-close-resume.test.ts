/**
 * Phase C re-review (Major) — closeFlexSeason must not strand a season open.
 *
 * The Finals row is inserted BEFORE the season is marked completed. If the completion
 * update fails, the organizer is told to try again — but the re-run used to hit the
 * early `existingFinal` return (alreadyClosed) and the season stayed open forever with
 * no podium and no seeded players. A re-run must resume the close on the existing Finals
 * (no second tournament, no duplicate seeds); a truly completed season still returns
 * alreadyClosed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const db: Record<string, any[]> = {};
  let seq = 0;
  const flags = { failSeasonComplete: false };

  function builder(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    let op: "select" | "update" | "insert" | "upsert" = "select";
    let patch: any = null;
    let inserts: any[] = [];
    const matched = () => (db[table] ?? []).filter((row) => filters.every((f) => f(row)));

    const exec = async (): Promise<{ data: any; error: any }> => {
      if (op === "insert" || op === "upsert") {
        const rows = inserts.map((row) => ({ id: `${table}-${++seq}`, ...row }));
        db[table] = [...(db[table] ?? []), ...rows];
        return { data: rows, error: null };
      }
      if (op === "update") {
        if (table === "league_seasons" && flags.failSeasonComplete) {
          return { data: null, error: { message: "season write refused" } };
        }
        const rows = matched();
        rows.forEach((row) => Object.assign(row, patch));
        return { data: rows, error: null };
      }
      return { data: matched(), error: null };
    };

    const first = async () => {
      const res = await exec();
      return { data: Array.isArray(res.data) ? (res.data[0] ?? null) : res.data, error: res.error };
    };
    const query: any = {
      select: () => query,
      update: (next: any) => {
        op = "update";
        patch = next;
        return query;
      },
      insert: (rows: any) => {
        op = "insert";
        inserts = Array.isArray(rows) ? rows : [rows];
        return query;
      },
      upsert: (rows: any) => {
        op = "upsert";
        inserts = Array.isArray(rows) ? rows : [rows];
        return query;
      },
      eq: (column: string, value: unknown) => {
        filters.push((row) => row[column] === value);
        return query;
      },
      in: (column: string, values: unknown[]) => {
        filters.push((row) => values.includes(row[column]));
        return query;
      },
      order: () => query,
      limit: () => query,
      maybeSingle: first,
      single: first,
      then: (resolve: any, reject: any) => exec().then(resolve, reject),
    };
    return query;
  }

  return { db, flags, client: { from: (table: string) => builder(table) } };
});

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: (validator: (d: unknown) => unknown) => {
        chain.validator = validator;
        return chain;
      },
      handler:
        (handler: (args: { data: unknown; context: unknown }) => unknown) =>
        async (options: { data?: unknown; context?: unknown } = {}) =>
          handler({
            data: chain.validator ? chain.validator(options.data ?? {}) : options.data,
            context: options.context ?? {},
          }),
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: vi.fn(), getRequestIP: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.client }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn(async () => undefined) }));
// C3-E: the close gate reads readiness first. These tests cover the completion path, so the season is ready.
vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => ({
    unplayedFixtures: 0,
    flexUnplayed: 0,
    flexDisputed: 0,
    disputedSheets: [],
    playedWithoutConfirmedSheet: 0,
    unpaidTeams: 0,
    endsAt: null,
    endDatePassed: true,
    hasMatches: true,
    isReady: true,
  }),
}));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: vi.fn() }));
vi.mock("@/lib/hitpay-mode", () => ({
  assertHitpayReady: vi.fn(),
  hitpayExpiryDateFromNow: vi.fn(),
  hitpayPaymentRequestsUrl: vi.fn(),
  resolveHitpayMode: vi.fn(),
}));

const SEASON_ID = "66666666-6666-4666-8666-666666666666";
const ORGANIZER = "organizer-1";

function seed(seasonStatus: string, withStrandedFinal: boolean) {
  for (const key of Object.keys(state.db)) delete state.db[key];
  state.flags.failSeasonComplete = false;
  state.db.league_seasons = [
    {
      id: SEASON_ID,
      league_id: "league-1",
      name: "S1",
      status: seasonStatus,
      leagues: { organizer_id: ORGANIZER, name: "KL Padel", sport: "padel", club_id: null },
    },
  ];
  state.db.flex_standings = [
    { season_id: SEASON_ID, user_id: "p1", division_id: null, league_points: 9, played: 3, won: 3 },
    { season_id: SEASON_ID, user_id: "p2", division_id: null, league_points: 6, played: 3, won: 2 },
  ];
  state.db.flex_players = [
    { season_id: SEASON_ID, user_id: "p1", rating: 1500, joined_at: "2030-01-01T00:00:00Z" },
    { season_id: SEASON_ID, user_id: "p2", rating: 1400, joined_at: "2030-01-02T00:00:00Z" },
  ];
  state.db.profiles = [
    { id: "p1", display_name: "One" },
    { id: "p2", display_name: "Two" },
  ];
  state.db.tournaments = withStrandedFinal ? [{ id: "final-1", league_season_id: SEASON_ID }] : [];
  state.db.tournament_teams = [];
}

async function close() {
  const { closeFlexSeason } = await import("@/lib/flex-leagues.functions");
  return (closeFlexSeason as unknown as (o: unknown) => Promise<any>)({
    data: { season_id: SEASON_ID },
    context: { supabase: state.client, userId: ORGANIZER },
  });
}

beforeEach(() => seed("open", false));

describe("closeFlexSeason — a failed completion is recoverable", () => {
  it("a completion failure throws and leaves the season open with no seeds", async () => {
    state.flags.failSeasonComplete = true;
    await expect(close()).rejects.toThrow(/could not be closed/);
    expect(state.db.league_seasons[0].status).toBe("open");
    expect(state.db.tournaments).toHaveLength(1);
    expect(state.db.tournament_teams).toHaveLength(0);
  });

  it("the re-run resumes on the existing Finals: completes, seeds once, no second tournament", async () => {
    state.flags.failSeasonComplete = true;
    await expect(close()).rejects.toThrow();
    state.flags.failSeasonComplete = false;

    const out = await close();
    expect(out.alreadyClosed).toBeUndefined();
    expect(out.tournamentId).toBe(state.db.tournaments[0].id);
    expect(state.db.tournaments).toHaveLength(1);
    expect(state.db.league_seasons[0].status).toBe("completed");
    expect(state.db.tournament_teams.map((t) => t.captain_id).sort()).toEqual(["p1", "p2"]);
    expect(state.db.league_season_celebrations?.length ?? 0).toBeGreaterThan(0);
  });

  it("resume skips players already seeded on the stranded Finals", async () => {
    seed("open", true);
    state.db.tournament_teams = [{ id: "t-existing", tournament_id: "final-1", captain_id: "p1" }];
    const out = await close();
    expect(out.tournamentId).toBe("final-1");
    expect(state.db.tournament_teams.filter((t) => t.captain_id === "p1")).toHaveLength(1);
    expect(state.db.tournament_teams.filter((t) => t.captain_id === "p2")).toHaveLength(1);
  });

  it("negative control: a completed season with its Finals still returns alreadyClosed and writes nothing", async () => {
    seed("completed", true);
    const out = await close();
    expect(out).toMatchObject({ tournamentId: "final-1", alreadyClosed: true, seeded: 0 });
    expect(state.db.tournament_teams).toHaveLength(0);
    expect(state.db.tournaments).toHaveLength(1);
  });
});
