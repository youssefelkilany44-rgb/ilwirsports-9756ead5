// Home proof tiles must report REAL app-wide public counts, not the wrong source:
//  - "sessions hosted worldwide" = public, non-cancelled, non-QA sessions ever hosted
//    (not the upcoming open-session snapshot, which was 0 once every session had ended);
//  - "MVPs honoured" = distinct players with a decided MVP (session_mvp_awards +
//    tournament_matches.mvp_user_id), never raw league MVP votes.
// Failed reads must surface as null/error, never as a confident zero.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Row = Record<string, any>;

const fixture = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  failTable: null as string | null,
  queried: [] as string[],
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: (...args: any[]) => unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("https://ilwir.test/"),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/admin-audit.server", () => ({ recordAdminAudit: vi.fn() }));

// Fixture-backed PostgREST-shaped client: applies the filters the code uses
// against the rows, so a dropped filter in the production query changes the count.
function database() {
  return {
    auth: { getClaims: vi.fn() },
    from(table: string) {
      fixture.queried.push(table);
      const preds: Array<(row: Row) => boolean> = [];
      let range: [number, number] | null = null;
      let head = false;
      let counted = false;
      const query: any = {
        select: (_cols: string, opts?: { head?: boolean; count?: string }) => {
          head = opts?.head === true;
          counted = opts?.count === "exact";
          return query;
        },
        eq: (c: string, v: unknown) => { preds.push((r) => r[c] === v); return query; },
        neq: (c: string, v: unknown) => { preds.push((r) => r[c] !== v); return query; },
        in: (c: string, v: unknown[]) => { preds.push((r) => v.includes(r[c])); return query; },
        gte: (c: string, v: unknown) => { preds.push((r) => r[c] >= String(v)); return query; },
        lte: (c: string, v: unknown) => { preds.push((r) => r[c] <= String(v)); return query; },
        not: (c: string, op: string, v: unknown) => {
          if (op === "is" && v === null) preds.push((r) => r[c] !== null && r[c] !== undefined);
          return query;
        },
        order: () => query,
        limit: () => query,
        abortSignal: () => query,
        range: (from: number, to: number) => { range = [from, to]; return query; },
        maybeSingle: async () => ({ data: null, error: null }),
        then(resolve: (r: unknown) => unknown, reject: (e: unknown) => unknown) {
          if (fixture.failTable === table) {
            return Promise.resolve({ data: null, count: null, error: { message: "boom" } }).then(resolve, reject);
          }
          const all = (fixture.tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
          const data = head ? null : range ? all.slice(range[0], range[1] + 1) : all;
          return Promise.resolve({ data, count: counted ? all.length : null, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}
vi.mock("@supabase/supabase-js", () => ({ createClient: () => database() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: database() }));

const SESSION = (id: string, over: Partial<Row> = {}): Row => ({
  id,
  title: `Session ${id}`,
  visibility: "public",
  status: "completed",
  start_at: "2026-10-01T10:00:00.000Z",
  ...over,
});

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fixture-public");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-service");
  fixture.failTable = null;
  fixture.queried = [];
  fixture.tables = {
    sessions: [
      SESSION("hosted-scheduled", { status: "scheduled", start_at: "2026-11-01T10:00:00.000Z" }),
      SESSION("hosted-live", { status: "live", start_at: "2026-10-25T10:00:00.000Z" }),
      SESSION("hosted-completed", { title: "Evening Hoops" }),
      SESSION("qa-bracket", { title: "[QA] smoke bracket" }),
      SESSION("qa-dash", { title: "qa-dash check" }),
      SESSION("qa-probe", { title: "probe" }),
      SESSION("private", { title: "Private club game", visibility: "private" }),
      SESSION("unlisted", { title: "Unlisted scrim", visibility: "unlisted" }),
      SESSION("cancelled", { title: "Rain off", status: "cancelled" }),
    ],
    session_mvp_awards: [
      { id: "a1", session_id: "hosted-completed", user_id: "u1" },
      { id: "a2", session_id: "hosted-live", user_id: "u2" },
      { id: "a3", session_id: "hosted-scheduled", user_id: "u1" },
    ],
    tournament_matches: [
      { id: "m1", mvp_user_id: "u2" },
      { id: "m2", mvp_user_id: "u3" },
      { id: "m3", mvp_user_id: null },
    ],
    league_mvp_votes: [
      { id: "v1", voter_id: "x1", candidate_id: "u4" },
      { id: "v2", voter_id: "x2", candidate_id: "u5" },
      { id: "v3", voter_id: "x3", candidate_id: "u6" },
    ],
  };
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Home sessions tile counts hosted sessions, not upcoming open ones", () => {
  it("countHostedSessions counts public, non-cancelled, non-QA sessions of every status", async () => {
    const { countHostedSessions } = await import("@/lib/home.functions");
    const read = await countHostedSessions(database() as any);
    // hosted-scheduled, hosted-live, hosted-completed only.
    expect(read.error).toBeNull();
    expect(read.count).toBe(3);
  });

  it("a failed hosted read is an error with no count, never zero", async () => {
    fixture.failTable = "sessions";
    const { countHostedSessions } = await import("@/lib/home.functions");
    const read = await countHostedSessions(database() as any);
    expect(read.error).not.toBeNull();
    expect(read.count).toBeNull();
  });

  it("getHomeFeed exposes hostedSessions for the tile and keeps openSessions for the radar", async () => {
    const { getHomeFeed } = await import("@/lib/home.functions");
    const feed: any = await getHomeFeed({} as any);
    expect(feed.stats.hostedSessions).toBe(3);
    expect(feed.stats.hostedSessionsState).toBeNull();
    expect(feed.stats).toHaveProperty("openSessions");
  });

  it("getHomeFeed reports a failed hosted read as an error state and a null count", async () => {
    fixture.failTable = "sessions";
    const { getHomeFeed } = await import("@/lib/home.functions");
    const feed: any = await getHomeFeed({} as any);
    expect(feed.stats.hostedSessions).toBeNull();
    expect(feed.stats.hostedSessionsState).toBe("error");
  });
});

describe("Home MVP tile counts distinct players honoured", () => {
  it("countMvpPlayers unions distinct session MVP awards and tournament MVPs", async () => {
    const { countMvpPlayers } = await import("@/lib/home.functions");
    const read = await countMvpPlayers(database() as any);
    // session awards -> u1, u2; tournament matches -> u2, u3; distinct = 3.
    expect(read.error).toBeNull();
    expect(read.count).toBe(3);
  });

  it("countMvpPlayers never counts raw league MVP votes", async () => {
    const { countMvpPlayers } = await import("@/lib/home.functions");
    const read = await countMvpPlayers(database() as any);
    expect(fixture.queried).not.toContain("league_mvp_votes");
    expect(read.count).not.toBe(3 + 3);
  });

  it("a failed award read is an error with no count, never zero", async () => {
    fixture.failTable = "session_mvp_awards";
    const { countMvpPlayers } = await import("@/lib/home.functions");
    const read = await countMvpPlayers(database() as any);
    expect(read.error).not.toBeNull();
    expect(read.count).toBeNull();
  });

  it("getHomeFeed exposes the distinct MVP count", async () => {
    const { getHomeFeed } = await import("@/lib/home.functions");
    const feed: any = await getHomeFeed({} as any);
    expect(feed.stats.mvps).toBe(3);
  });
});

describe("Home tile wiring (spec 021 FR-003: app-wide public count, never personal)", () => {
  const ROOT = join(__dirname, "..", "..");
  const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

  it("the sessions tile is fed from hostedSessions, not openSessions or the personal count", () => {
    const route = read("src/routes/_tabs.index.tsx");
    expect(route).toContain("<GlobalProofTiles sessions={stats?.hostedSessions}");
    expect(route).not.toMatch(/<GlobalProofTiles sessions=\{stats\?\.openSessions\}/);
    expect(route).not.toMatch(/<GlobalProofTiles sessions=\{stats\?\.sessions\}/);
  });
});
