/**
 * T030 / PD D6-F1 — the readiness gate above the flex flow must not lie.
 *
 * The task text says "Readiness must refuse READY on an empty season; that fix
 * is in `e74ec359d`, so verify it." Verified: it is NOT there. What e74ec359d
 * fixed is a different hole — the MCP tool `admin_season_close_readiness` read
 * `league_fixtures` only, so a flex season reported READY with fixture_count 0.
 * The empty-season rule does not exist on either surface:
 *
 *  - `computeSeasonCloseReadiness` computes
 *    `isReady = unplayedFixtures === 0 && unpaidTeams === 0 && endDatePassed`.
 *    A season with no fixtures, no flex matches and no teams satisfies all
 *    three, so an empty season whose end date has passed reports READY — one
 *    mis-click from freezing an empty table and seeding a knockout out of
 *    nothing. The Close button stays enabled by design (the organiser may
 *    override), so the checklist row is the only thing standing between a
 *    mis-click and an audited override nobody meant to make.
 *
 *  - the server-side readiness the organiser's console renders never reads
 *    `flex_matches` at all, so it still has the D6 hole the MCP tool was
 *    fixed for: a flex season with two proposed matches reports zero blockers.
 *
 * These are behavioural tests over the real code with a PostgREST double, not
 * source-shape assertions — a mock that agrees with a broken `isReady` proves
 * nothing, so the double throws on any table the implementation should not be
 * reading and the assertions are on the returned object.
 *
 * Evidence class: LOCAL_TESTED.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

/**
 * Every table either readiness surface is allowed to read. Anything else is a
 * bug — most importantly `league_teams`, whose single SELECT policy is
 * "captain reads own", so a direct read silently renders every season as
 * zero unpaid teams for everyone else.
 */
// `leagues` is read only by the 024-E access check (the organiser of the season's league), not by the counts.
const ALLOWED_TABLES = [
  "league_seasons",
  "league_fixtures",
  "flex_matches",
  "flex_match_results",
  "leagues",
];

function builder(table: string) {
  if (!ALLOWED_TABLES.includes(table)) {
    throw new Error(`unexpected table read: ${table}`);
  }
  let rows: Row[] = [...(tables[table] ?? [])];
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

// Run the real handler without the framework's build-time RPC extraction.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: any = {
      middleware: () => b,
      inputValidator: () => b,
      handler: (fn: (...a: any[]) => unknown) => fn,
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/public-league-teams", () => ({
  listPublicLeagueTeams: async () => (tables.league_teams ?? []) as never,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => builder(t) },
}));

// The MCP tool's staff gate and service-role client, same doubles as the
// Phase D test so the two surfaces are compared under identical conditions.
vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin"],
  requireStaff: async () => ({ ok: true }),
  guardStaffError: () => ({ content: [{ type: "text", text: "denied" }], isError: true }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseServiceRole: () => ({ from: (t: string) => builder(t) }),
}));

const SEASON = "11111111-1111-4111-8111-111111111111";
const LEAGUE = "22222222-2222-4222-8222-222222222222";
const ORGANIZER = "33333333-3333-4333-8333-333333333333";
const PAST = "2026-01-01T00:00:00.000Z";
const FUTURE = "2099-01-01T00:00:00.000Z";

async function readiness(seasonId = SEASON) {
  const mod = await import("@/lib/season-close-readiness.functions");
  const fn = (mod as any).getSeasonCloseReadiness;
  // 024-E: the readiness read requires a caller who may see it. The organiser of the season's league is the
  // caller here, so the assertions below stay about the counts, not the access check (see league-readiness-authz).
  const context = {
    supabase: { from: (t: string) => builder(t), rpc: async () => ({ data: false, error: null }) },
    userId: ORGANIZER,
  };
  return (await fn({ data: { season_id: seasonId }, context })) as {
    unplayedFixtures: number;
    disputedSheets: unknown[];
    playedWithoutConfirmedSheet: number;
    unpaidTeams: number;
    endDatePassed: boolean;
    isReady: boolean;
    hasMatches?: boolean;
    flexUnplayed?: number;
    flexDisputed?: number;
  };
}

async function mcpReadiness(seasonId = SEASON) {
  const mod = await import("@/lib/mcp/tools/admin-season-close-readiness");
  const tool: any = (mod as any).default;
  const out = await tool.handler({ season_id: seasonId }, {} as any);
  return { isReady: out.structuredContent.is_ready as boolean, text: out.content[0].text as string };
}

beforeEach(() => {
  tables.league_seasons = [{ id: SEASON, league_id: LEAGUE, ends_at: PAST }];
  tables.leagues = [{ id: LEAGUE, organizer_id: ORGANIZER, organizer_user_id: null }];
  tables.league_fixtures = [];
  tables.flex_matches = [];
  tables.flex_match_results = [];
  tables.league_teams = [];
});

describe("the server-side readiness the organiser's console renders", () => {
  it("refuses READY on an empty season", async () => {
    // No fixtures, no flex matches, no teams, end date passed. Every count is
    // zero, which is exactly why the old formula called it ready.
    const r = await readiness();
    expect(r.hasMatches).toBe(false);
    expect(r.isReady).toBe(false);
  });

  it("names the empty season as a blocker rather than silently passing", async () => {
    // A refusal the organiser cannot see is a refusal they will override. The
    // returned object has to carry the reason.
    const r = await readiness();
    expect(r.hasMatches).toBe(false);
    expect(r.unplayedFixtures).toBe(0);
    expect(r.unpaidTeams).toBe(0);
    expect(r.endDatePassed).toBe(true);
  });

  it("sees a flex match still in proposed — the D6 hole, on this surface", async () => {
    // A flex season has no league_fixtures rows at all, so the fixture-only
    // read reported zero blockers while two matches sat unplayed.
    tables.flex_matches = [
      { id: "m1", season_id: SEASON, status: "proposed" },
      { id: "m2", season_id: SEASON, status: "proposed" },
    ];
    const r = await readiness();
    expect(r.flexUnplayed).toBe(2);
    expect(r.unplayedFixtures).toBe(0);
    expect(r.isReady).toBe(false);
  });

  it("sees an accepted flex match that was never played", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "accepted" }];
    const r = await readiness();
    expect(r.flexUnplayed).toBe(1);
    expect(r.isReady).toBe(false);
  });

  it("blocks on a disputed flex result even though the match itself is confirmed", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "confirmed" }];
    tables.flex_match_results = [{ match_id: "m1", status: "disputed" }];
    const r = await readiness();
    expect(r.flexDisputed).toBe(1);
    expect(r.isReady).toBe(false);
  });

  it("negative control: a confirmed flex match with no dispute is READY", async () => {
    // The guard must not be a blanket refusal — a settled flex season closes.
    tables.flex_matches = [
      { id: "m1", season_id: SEASON, status: "confirmed" },
      { id: "m2", season_id: SEASON, status: "void" },
    ];
    tables.flex_match_results = [{ match_id: "m1", status: "confirmed" }];
    const r = await readiness();
    expect(r.hasMatches).toBe(true);
    expect(r.flexUnplayed).toBe(0);
    expect(r.flexDisputed).toBe(0);
    expect(r.isReady).toBe(true);
  });

  it("team-league behaviour is unchanged: a scheduled fixture still blocks", async () => {
    tables.league_fixtures = [{ id: "f1", season_id: SEASON, status: "scheduled", sheet_status: "draft" }];
    const r = await readiness();
    expect(r.unplayedFixtures).toBe(1);
    expect(r.isReady).toBe(false);
  });

  it("a fully played team season with paid teams and a past end date is READY", async () => {
    tables.league_fixtures = [
      { id: "f1", season_id: SEASON, status: "played", sheet_status: "confirmed" },
      { id: "f2", season_id: SEASON, status: "played", sheet_status: "confirmed" },
    ];
    const r = await readiness();
    expect(r.hasMatches).toBe(true);
    expect(r.isReady).toBe(true);
  });

  it("a season whose end date has not passed is not ready even when settled", async () => {
    tables.league_seasons = [{ id: SEASON, league_id: LEAGUE, ends_at: FUTURE }];
    tables.league_fixtures = [{ id: "f1", season_id: SEASON, status: "played", sheet_status: "confirmed" }];
    const r = await readiness();
    expect(r.endDatePassed).toBe(false);
    expect(r.isReady).toBe(false);
  });

  it("never reads league_teams directly — the double throws if it does", async () => {
    // STEP 0: one SELECT policy, "captain reads own". A direct read renders
    // every season as zero unpaid for everyone else, which is a READY lie.
    tables.league_teams = [{ status: "pending_payment" }];
    const r = await readiness();
    expect(r.unpaidTeams).toBe(1);
    expect(r.isReady).toBe(false);
  });
});

describe("the MCP tool admin_season_close_readiness", () => {
  it("refuses READY on an empty season", async () => {
    const r = await mcpReadiness();
    expect(r.isReady).toBe(false);
    expect(r.text).toMatch(/empty|no matches|nothing to close/i);
  });

  it("keeps the e74ec359d flex fix: a proposed flex match still blocks", async () => {
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "proposed" }];
    const r = await mcpReadiness();
    expect(r.isReady).toBe(false);
    expect(r.text).toMatch(/flex match/i);
  });

  it("negative control: a settled season with no fixtures is still READY", async () => {
    // A flex season with one confirmed match and no league_fixtures is the
    // exact shape the D6 fix was written for.
    tables.flex_matches = [{ id: "m1", season_id: SEASON, status: "confirmed" }];
    tables.flex_match_results = [{ match_id: "m1", status: "confirmed" }];
    const r = await mcpReadiness();
    expect(r.isReady).toBe(true);
  });
});
