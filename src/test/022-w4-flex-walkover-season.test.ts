/**
 * 022 / Phase C / W4 — walkover compensation, and the completed-season freeze on the result paths.
 *
 *  - reportFlexWalkover inserted the flex_match_results row and then, if the flex_matches status update
 *    failed, left that pending row behind. The fix deletes the row it just inserted and returns a friendly error.
 *  - finalizeFlexMatchResult and the auto-confirm runner must refuse a completed season, the same rule as
 *    assertFlexSeasonOpen.
 *  - closeFlexSeason must check the league_seasons completion error and return a podium warning. That
 *    handler needs the full season setup, so it is pinned at source level here.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  const db: Record<string, any[]> = {};
  let seq = 0;
  const flags = { failMatchUpdate: false };

  function builder(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    let op: "select" | "update" | "insert" | "delete" = "select";
    let patch: any = null;
    let inserts: any[] = [];
    const matched = () => (db[table] ?? []).filter((row) => filters.every((f) => f(row)));

    const exec = async (): Promise<{ data: any; error: any }> => {
      if (op === "insert") {
        const rows = inserts.map((row) => ({ id: `${table}-${++seq}`, seq, ...row }));
        db[table] = [...(db[table] ?? []), ...rows];
        return { data: rows, error: null };
      }
      if (op === "update") {
        if (table === "flex_matches" && flags.failMatchUpdate) {
          return { data: null, error: { message: "flex_matches write refused" } };
        }
        const rows = matched();
        rows.forEach((row) => Object.assign(row, patch));
        return { data: rows, error: null };
      }
      if (op === "delete") {
        const doomed = new Set(matched());
        db[table] = (db[table] ?? []).filter((row) => !doomed.has(row));
        return { data: null, error: null };
      }
      return { data: matched(), error: null };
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
      delete: () => {
        op = "delete";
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
      lt: (column: string, value: string) => {
        filters.push((row) => row[column] < value);
        return query;
      },
      order: () => query,
      limit: () => query,
      maybeSingle: async () => {
        const res = await exec();
        return {
          data: Array.isArray(res.data) ? (res.data[0] ?? null) : res.data,
          error: res.error,
        };
      },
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
        async (options: { data?: unknown; context?: unknown } = {}) => {
          const data = chain.validator ? chain.validator(options.data ?? {}) : options.data;
          return handler({ data, context: options.context ?? {} });
        },
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: vi.fn(),
  getRequestIP: vi.fn(),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.client }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn(async () => undefined) }));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: vi.fn() }));
vi.mock("@/lib/hitpay-mode", () => ({
  assertHitpayReady: vi.fn(),
  hitpayExpiryDateFromNow: vi.fn(),
  hitpayPaymentRequestsUrl: vi.fn(),
  resolveHitpayMode: vi.fn(),
}));

const MATCH_ID = "55555555-5555-4555-8555-555555555555";
const SEASON_ID = "66666666-6666-4666-8666-666666666666";
const A = "user-a";
const B = "user-b";

function seed(seasonStatus: string) {
  for (const key of Object.keys(state.db)) delete state.db[key];
  state.db.flex_matches = [
    {
      id: MATCH_ID,
      status: "accepted",
      season_id: SEASON_ID,
      scheduled_at: "2030-01-09T10:00:00.000Z",
      side_a_player_id: "pa",
      side_b_player_id: "pb",
      partner_a_id: null,
      partner_b_id: null,
      side_a_scanned_at: "2030-01-09T10:01:00.000Z",
      side_b_scanned_at: null,
      side_a: { user_id: A },
      side_b: { user_id: B },
      partner_a: null,
      partner_b: null,
    },
  ];
  state.db.league_seasons = [{ id: SEASON_ID, league_id: "league-1", status: seasonStatus }];
  state.db.flex_match_results = [];
  state.db.admin_audit_log = [];
  state.flags.failMatchUpdate = false;
}

const results = () => state.db.flex_match_results ?? [];

beforeEach(() => {
  vi.clearAllMocks();
  seed("active");
});

describe("reportFlexWalkover — compensation", () => {
  it("deletes the result row it inserted when the lifecycle update fails, and returns a friendly error", async () => {
    const { reportFlexWalkover } = await import("@/lib/flex-leagues.functions");
    state.flags.failMatchUpdate = true;

    await expect(
      (reportFlexWalkover as unknown as (o: unknown) => Promise<unknown>)({
        data: { match_id: MATCH_ID, winner_side: "a" },
        context: { supabase: state.client, userId: A },
      }),
    ).rejects.toThrow(/could not record the walkover just now\. Nothing was changed/);

    // Negative control: before the fix the pending walkover row stayed behind.
    expect(results()).toHaveLength(0);
  });

  it("keeps the result row when the lifecycle update succeeds", async () => {
    const { reportFlexWalkover } = await import("@/lib/flex-leagues.functions");

    const out = await (reportFlexWalkover as unknown as (o: unknown) => Promise<any>)({
      data: { match_id: MATCH_ID, winner_side: "a" },
      context: { supabase: state.client, userId: A },
    });

    expect(out).toMatchObject({ ok: true, winnerSide: "a" });
    expect(results()).toHaveLength(1);
    expect(results()[0]).toMatchObject({ status: "pending_confirm", match_format: "walkover" });
    expect(state.db.flex_matches[0].status).toBe("reported");
  });
});

describe("a completed season is frozen on every result path", () => {
  it("finalizeFlexMatchResult refuses a match in a completed season and writes nothing", async () => {
    seed("completed");
    state.db.flex_match_results = [
      {
        id: "r1",
        match_id: MATCH_ID,
        status: "pending_confirm",
        winner_side: "a",
        sets: [],
        match_format: "walkover",
      },
    ];
    const { finalizeFlexMatchResult } = await import("@/lib/flex-leagues.functions");

    await expect(
      finalizeFlexMatchResult(state.client, {
        matchId: MATCH_ID,
        actorUserId: A,
        notification: { title: "t", body: "b", event: "e", dedupeKey: "k" },
      }),
    ).rejects.toThrow("season_closed");
    expect(results()[0].status).toBe("pending_confirm");
  });

  it("the auto-confirm runner settles an open season's stale result but skips a completed season's", async () => {
    const longAgo = "2020-01-01T00:00:00.000Z";
    state.db.flex_matches = [
      { id: "m-open", status: "reported", season_id: "s-open" },
      { id: "m-closed", status: "reported", season_id: "s-closed" },
    ];
    state.db.league_seasons = [
      { id: "s-open", league_id: "l", status: "active" },
      { id: "s-closed", league_id: "l", status: "completed" },
    ];
    state.db.flex_match_results = [
      { id: "r-open", match_id: "m-open", status: "pending_confirm", reported_at: longAgo },
      { id: "r-closed", match_id: "m-closed", status: "pending_confirm", reported_at: longAgo },
    ];
    const { runAutoConfirmStaleFlexResults } = await import("@/lib/flex-leagues.functions");

    const out = await runAutoConfirmStaleFlexResults();

    expect(out).toEqual({ flipped: 1 });
    expect(state.db.flex_match_results.find((r) => r.id === "r-open").status).toBe(
      "auto_confirmed",
    );
    // Negative control: before the fix the closed season's result was auto-confirmed too.
    expect(state.db.flex_match_results.find((r) => r.id === "r-closed").status).toBe(
      "pending_confirm",
    );
    expect(state.db.flex_matches.find((m) => m.id === "m-closed").status).toBe("reported");
  });
});

describe("closeFlexSeason — completion error and podium warning (source level)", () => {
  // The completion error and the podium warning live in the shared engine (C3-E1), not the server function.
  const flex = readFileSync(resolve(process.cwd(), "src/lib/flex-leagues.functions.ts"), "utf8");
  const start = flex.indexOf("export async function runFlexSeasonClose(");
  const end = flex.indexOf("\nexport ", start + 10);
  const body = flex.slice(start, end === -1 ? undefined : end);

  it("checks the season completion error before the podium is written", () => {
    const completion = body.indexOf("completeError");
    const podium = body.indexOf("league_season_celebrations");
    expect(completion).toBeGreaterThan(-1);
    expect(body).toMatch(/if \(completeError\)[\s\S]{0,400}throw new Error/);
    expect(completion).toBeLessThan(podium);
  });

  it("returns a podium warning in the result, not only a console line", () => {
    expect(body).toMatch(/let honoursWarning: string \| null = null/);
    expect(body).toMatch(/honoursWarning = PODIUM_WARNING/);
    expect(body).toMatch(
      /return \{ tournamentId: tournament\.id as string, seeded: seeded\.length, honoursWarning \}/,
    );
  });
});
