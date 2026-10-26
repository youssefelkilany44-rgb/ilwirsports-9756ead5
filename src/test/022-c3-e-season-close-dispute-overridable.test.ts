/**
 * Lovable scan 2026-10-26: "Staff can't close a season over a disputed result".
 *
 * C3-E made a dispute the one blocker staff may override with a reason. But a disputed flex match was
 * also counted as unfinished, and a played fixture with a disputed sheet was also counted as "without
 * both sign-offs" — both hard blockers — so the override could never apply. A dispute is now counted
 * once, as a dispute. Without an override the season still cannot close.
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

async function readiness(): Promise<any> {
  const { getSeasonCloseReadiness } = await import("@/lib/season-close-readiness.functions");
  // 024-E: the readiness read needs a caller who may see it; the league organiser is that caller here.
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

import { evaluateSeasonCloseGate } from "@/lib/leagues/season-close-gate";

const OVERRIDE = { reason: "Score confirmed with both captains by phone" };

describe("a dispute is counted once, so the staff override can apply", () => {
  it.each([
    ["match status disputed", { status: "disputed" }, null],
    ["reported match with a disputed result", { status: "reported" }, "disputed"],
    ["disputed match with a disputed result", { status: "disputed" }, "disputed"],
  ])("flex: %s counts as one dispute, not as unfinished", async (_label, match, resultStatus) => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, ...match }];
    tables.flex_match_results = resultStatus ? [{ match_id: "m1", status: resultStatus }] : [];
    const r = await readiness();
    expect(r.flexUnplayed).toBe(0);
    expect(r.flexDisputed).toBe(1);
    expect(r.isReady).toBe(false);
    expect(evaluateSeasonCloseGate(r).ok).toBe(false);
    expect(evaluateSeasonCloseGate(r, OVERRIDE)).toEqual({ ok: true, overriddenDisputes: 1 });
  });

  it("team league: a played fixture with a disputed sheet is a dispute, not an unsigned result", async () => {
    tables.league_fixtures = [
      {
        id: "f1",
        season_id: SEASON,
        round: 1,
        status: "played",
        sheet_status: "disputed",
        sheet_dispute_note: "score",
      },
    ];
    const r = await readiness();
    expect(r.playedWithoutConfirmedSheet).toBe(0);
    expect(r.disputedSheets).toHaveLength(1);
    expect(r.isReady).toBe(false);
    expect(evaluateSeasonCloseGate(r).ok).toBe(false);
    expect(evaluateSeasonCloseGate(r, OVERRIDE)).toEqual({ ok: true, overriddenDisputes: 1 });
  });

  it("negative control: an unsigned (pending_confirm) sheet is still a hard blocker, override or not", async () => {
    tables.league_fixtures = [
      {
        id: "f1",
        season_id: SEASON,
        round: 1,
        status: "played",
        sheet_status: "pending_confirm",
        sheet_dispute_note: null,
      },
    ];
    const r = await readiness();
    expect(r.playedWithoutConfirmedSheet).toBe(1);
    expect(evaluateSeasonCloseGate(r, OVERRIDE).ok).toBe(false);
  });

  it("negative control: an unfinished flex match is still a hard blocker, override or not", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "reported" }];
    tables.flex_match_results = [{ match_id: "m1", status: "pending_confirm" }];
    const r = await readiness();
    expect(r.flexUnplayed).toBe(1);
    expect(evaluateSeasonCloseGate(r, OVERRIDE).ok).toBe(false);
  });
});
