/**
 * 022 / Phase C / W4 — season close readiness counts every unfinished flex match.
 *
 * The count was `status IN ('proposed','accepted')`, so a match left at 'reported' or 'attended', or a
 * match with a result still pending_confirm, let the season report READY. The rule is now: a flex match is
 * unplayed unless it is confirmed or void, and a pending_confirm result also counts. Each match counts once.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const tables = vi.hoisted(() => ({}) as Record<string, any[]>);

function builder(table: string) {
  let rows: any[] = [...(tables[table] ?? [])];
  const api: any = {
    select: () => api,
    eq: (col: string, val: unknown) => {
      rows = rows.filter((r) => r[col] === val);
      return api;
    },
    in: (col: string, vals: unknown[]) => {
      rows = rows.filter((r) => vals.includes(r[col]));
      return api;
    },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null }),
  };
  return api;
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: (validator: (d: unknown) => unknown) => {
        chain.validator = validator;
        return chain;
      },
      handler:
        (handler: (args: { data: unknown; context?: unknown }) => unknown) =>
        async (options: { data?: unknown; context?: unknown } = {}) =>
          handler({
            data: chain.validator ? chain.validator(options.data ?? {}) : options.data,
            context: options.context,
          }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => builder(table) },
}));
vi.mock("@/lib/public-league-teams", () => ({ listPublicLeagueTeams: vi.fn(async () => []) }));

const SEASON = "77777777-7777-4777-8777-777777777777";
const LEAGUE = "88888888-8888-4888-8888-888888888888";
const ORGANIZER = "99999999-9999-4999-8999-999999999999";

async function readiness(): Promise<{
  isReady: boolean;
  flexUnplayed: number;
  flexDisputed: number;
}> {
  const { getSeasonCloseReadiness } = await import("@/lib/season-close-readiness.functions");
  // 024-E: the readiness read needs a caller who may see it. The organiser of the season's league is that
  // caller here, so these cases stay about the unplayed-match count, not the access check.
  const context = {
    supabase: { from: (t: string) => builder(t), rpc: async () => ({ data: false, error: null }) },
    userId: ORGANIZER,
  };
  return (getSeasonCloseReadiness as unknown as (o: unknown) => Promise<any>)({
    data: { season_id: SEASON },
    context,
  });
}

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key];
  // An ended season, so the end-date gate is not what decides the result.
  tables.league_seasons = [{ id: SEASON, league_id: LEAGUE, ends_at: "2020-01-01T00:00:00.000Z" }];
  tables.leagues = [{ id: LEAGUE, organizer_id: ORGANIZER, organizer_user_id: null }];
  tables.league_fixtures = [];
  tables.flex_matches = [];
  tables.flex_match_results = [];
});

describe("flex unplayed count (W4)", () => {
  // 'disputed' is a dispute (C3-E, overridable with a reason), not an unplayed match: see
  // 022-c3-e-season-close-dispute-overridable.test.ts and the case below.
  it.each(["reported", "attended", "proposed", "accepted"])(
    "a match left at '%s' is unplayed and blocks the close",
    async (status) => {
      tables.flex_matches = [{ id: "m1", season_id: SEASON, status }];
      const r = await readiness();
      expect(r.flexUnplayed).toBe(1);
      expect(r.isReady).toBe(false);
    },
  );

  it("a match left at 'disputed' still blocks the close, as a dispute (C3-E)", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "disputed" }];
    const r = await readiness();
    expect(r.flexDisputed).toBe(1);
    expect(r.isReady).toBe(false);
  });

  it("a confirmed match whose result is still pending_confirm blocks the close", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "confirmed" }];
    tables.flex_match_results = [{ match_id: "m1", status: "pending_confirm" }];
    const r = await readiness();
    expect(r.flexUnplayed).toBe(1);
    expect(r.isReady).toBe(false);
  });

  it("a match that is both unfinished and pending counts once", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "reported" }];
    tables.flex_match_results = [{ match_id: "m1", status: "pending_confirm" }];
    expect((await readiness()).flexUnplayed).toBe(1);
  });

  it("negative control: confirmed and void matches with no pending result are READY", async () => {
    tables.flex_matches = [
      { id: "m1", season_id: SEASON, status: "confirmed" },
      { id: "m2", season_id: SEASON, status: "void" },
    ];
    tables.flex_match_results = [{ match_id: "m1", status: "confirmed" }];
    const r = await readiness();
    expect(r.flexUnplayed).toBe(0);
    expect(r.isReady).toBe(true);
  });

  it("disputed results are still reported as disputes", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "confirmed" }];
    tables.flex_match_results = [{ match_id: "m1", status: "disputed" }];
    const r = await readiness();
    expect(r.flexDisputed).toBe(1);
    expect(r.isReady).toBe(false);
  });
});
