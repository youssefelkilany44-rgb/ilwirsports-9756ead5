// Home proof tiles must report REAL app-wide public counts, not the wrong source:
//  - "sessions hosted worldwide" = public, non-cancelled, non-QA sessions ever hosted
//    (not the upcoming open-session snapshot, which was 0 once every session had ended);
//  - "MVPs honoured" = distinct players with a decided MVP (session_mvp_awards +
//    tournament_matches.mvp_user_id), never raw league MVP votes.
// Failed reads must surface as null/error, never as a confident zero.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SESSION_QA_POSTGRES_PATTERN } from "@/lib/session-qa";

type Row = Record<string, any>;

const fixture = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  failTable: null as string | null,
  queried: [] as string[],
  selects: [] as Array<{ table: string; head: boolean; count: string | undefined }>,
  filters: [] as Array<{ table: string; column: string; operator: string; value: unknown }>,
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
function database(role: "anon" | "service" = "service") {
  return {
    auth: { getClaims: vi.fn() },
    rpc: async (name: string, args?: Record<string, unknown>) =>
      name === "count_validated_public_sessions" && typeof args?._qa_regex === "string"
        ? { data: 2, error: null }
        : { data: null, error: { message: "unexpected_rpc" } },
    from(table: string) {
      fixture.queried.push(table);
      const preds: Array<(row: Row) => boolean> = [];
      let range: [number, number] | null = null;
      let head = false;
      let counted = false;
      let sort: { column: string; ascending: boolean; referencedTable?: string } | null = null;
      let orFilter: string | null = null;
      let selection = "";
      const columnValue = (row: Row, column: string) => {
        if (!column.startsWith("session.")) return row[column];
        const sessionId = row.session_id;
        return (fixture.tables.sessions ?? []).find((session) => session.id === sessionId)?.[
          column.slice("session.".length)
        ];
      };
      const query: any = {
        select: (columns: string, opts?: { head?: boolean; count?: string }) => {
          selection = columns;
          head = opts?.head === true;
          counted = opts?.count === "exact";
          fixture.selects.push({ table, head, count: opts?.count });
          return query;
        },
        eq: (c: string, v: unknown) => {
          preds.push((r) => columnValue(r, c) === v);
          return query;
        },
        neq: (c: string, v: unknown) => {
          preds.push((r) => columnValue(r, c) !== v);
          return query;
        },
        in: (c: string, v: unknown[]) => {
          preds.push((r) => v.includes(columnValue(r, c)));
          return query;
        },
        gte: (c: string, v: unknown) => {
          preds.push((r) => String(columnValue(r, c) ?? "") >= String(v));
          return query;
        },
        lte: (c: string, v: unknown) => {
          preds.push((r) => String(columnValue(r, c) ?? "") <= String(v));
          return query;
        },
        or: (filters: string) => {
          orFilter = filters;
          return query;
        },
        not: (c: string, op: string, v: unknown) => {
          fixture.filters.push({ table, column: c, operator: op, value: v });
          if (op === "is" && v === null)
            preds.push((r) => columnValue(r, c) !== null && columnValue(r, c) !== undefined);
          if (op === "match" && typeof v === "string") {
            const expression = new RegExp(v);
            preds.push((r) => {
              const value = columnValue(r, c);
              return typeof value !== "string" || !expression.test(value);
            });
          }
          return query;
        },
        order: (column: string, opts?: { ascending?: boolean; referencedTable?: string }) => {
          sort = {
            column,
            ascending: opts?.ascending !== false,
            referencedTable: opts?.referencedTable,
          };
          return query;
        },
        abortSignal: () => query,
        limit: (count: number) => {
          range = [0, count - 1];
          return query;
        },
        range: (from: number, to: number) => {
          range = [from, to];
          return query;
        },
        maybeSingle: async () => ({ data: null, error: null }),
        then(resolve: (r: unknown) => unknown, reject: (e: unknown) => unknown) {
          if (role === "anon" && table === "session_mvp_awards") {
            return Promise.resolve({ data: null, count: null, error: { code: "42501", message: "permission denied for table session_mvp_awards" } }).then(resolve, reject);
          }
          if (fixture.failTable === table) {
            return Promise.resolve({ data: null, count: null, error: { message: "boom" } }).then(
              resolve,
              reject,
            );
          }
          let all = (fixture.tables[table] ?? []).filter((row) =>
            preds.every((predicate) => predicate(row)),
          );
          if (orFilter) {
            const joinedOrAttended =
              /^status\.eq\.joined,and\(status\.eq\.attended,attended_at\.not\.is\.null\)$/.test(
                orFilter,
              );
            if (joinedOrAttended) {
              all = all.filter(
                (row) =>
                  row.status === "joined" || (row.status === "attended" && row.attended_at != null),
              );
            }
          }
          if (sort && !sort.referencedTable) {
            const activeSort = sort;
            all = [...all].sort((a, b) => {
              const aValue = a[activeSort.column];
              const bValue = b[activeSort.column];
              const order = String(aValue ?? "").localeCompare(String(bValue ?? ""));
              return activeSort.ascending ? order : -order;
            });
          }
          const data = head ? null : range ? all.slice(range[0], range[1] + 1) : all;
          if (selection.includes("session:session_id!inner(")) {
            const projection =
              selection.match(/session:session_id!inner\(([^)]+)\)/)?.[1]?.split(",") ?? [];
            const joined = (range ? all.slice(range[0], range[1] + 1) : all).flatMap(
              (participant) => {
                const session = fixture.tables.sessions?.find(
                  (row) => row.id === participant.session_id,
                );
                if (!session) return [];
                const projected = Object.fromEntries(
                  projection.map((field) => [field, session[field]]),
                );
                return [{ ...participant, session: projected }];
              },
            );
            return Promise.resolve({
              data: joined,
              count: counted ? joined.length : null,
              error: null,
            }).then(resolve, reject);
          }
          return Promise.resolve({ data, count: counted ? all.length : null, error: null }).then(
            resolve,
            reject,
          );
        },
      };
      return query;
    },
  };
}
vi.mock("@supabase/supabase-js", () => ({ createClient: () => database("anon") }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: database("service") }));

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
  fixture.selects = [];
  fixture.filters = [];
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

describe("Legacy public hosted-session count (separate from A90 validated tile)", () => {
  it("finds an eligible recap on the second participant page, ignoring joined and missing check-ins", async () => {
    const { getLatestPostSessionRecap } = await import("@/lib/home.functions");
    fixture.tables.sessions = [
      SESSION("older", {
        host_id: "other",
        end_at: "2026-10-25T20:00:00.000Z",
        status: "completed",
      }),
      SESSION("latest", {
        host_id: "other",
        end_at: "2026-10-26T20:00:00.000Z",
        status: "completed",
      }),
      SESSION("joined", {
        host_id: "other",
        end_at: "2026-10-27T20:00:00.000Z",
        status: "completed",
      }),
    ];
    fixture.tables.session_participants = [
      ...Array.from({ length: 1000 }, (_, i) => ({
        id: `p${String(i).padStart(4, "0")}`,
        session_id: "older",
        user_id: "viewer",
        status: "attended",
        attended_at: "2026-10-25T19:00:00Z",
      })),
      {
        id: "p1000",
        session_id: "latest",
        user_id: "viewer",
        status: "attended",
        attended_at: "2026-10-26T19:00:00Z",
      },
      { id: "p1001", session_id: "joined", user_id: "viewer", status: "joined", attended_at: null },
      {
        id: "p1002",
        session_id: "joined",
        user_id: "viewer",
        status: "attended",
        attended_at: null,
      },
    ];
    const recap = await getLatestPostSessionRecap(
      database() as never,
      "viewer",
      new Date("2026-10-27T21:00:00.000Z"),
    );
    expect(recap?.id).toBe("latest");
    // Negative control: without the second-page candidate, joined/no-check-in cannot win.
    fixture.tables.session_participants = fixture.tables.session_participants.filter(
      (row) => row.id !== "p1000",
    );
    const withoutLatest = await getLatestPostSessionRecap(
      database() as never,
      "viewer",
      new Date("2026-10-27T21:00:00.000Z"),
    );
    expect(withoutLatest?.id).toBe("older");
  });

  it("gets the latest ended session this viewer hosted or attended, within 14 days", async () => {
    const { getLatestPostSessionRecap } = await import("@/lib/home.functions");
    fixture.tables.session_participants = [
      {
        id: "p0",
        session_id: "attended-old",
        user_id: "viewer-1",
        status: "attended",
        attended_at: "2026-10-20T19:00:00Z",
      },
      {
        id: "p1",
        session_id: "attended-recent",
        user_id: "viewer-1",
        status: "attended",
        attended_at: "2026-10-26T19:00:00Z",
      },
      { id: "p3", session_id: "someone-else", user_id: "viewer-2", status: "attended" },
      { id: "p4", session_id: "joined-only", user_id: "viewer-1", status: "joined" },
    ];
    fixture.tables.sessions = [
      SESSION("hosted", {
        host_id: "viewer-1",
        title: "Hosted session",
        slug: "hosted",
        end_at: "2026-10-25T20:00:00.000Z",
        status: "completed",
      }),
      SESSION("attended-recent", {
        host_id: "other",
        title: "Recent played game",
        slug: "recent",
        end_at: "2026-10-26T20:00:00.000Z",
        status: "completed",
      }),
      SESSION("qa-newer", {
        host_id: "viewer-1",
        title: "probe run",
        slug: "qa",
        end_at: "2026-10-27T20:00:00.000Z",
        status: "completed",
      }),
      SESSION("attended-old", {
        host_id: "other",
        title: "Old game",
        slug: "old",
        end_at: "2026-10-20T20:00:00.000Z",
        status: "completed",
      }),
      SESSION("joined-only", {
        host_id: "other",
        title: "Joined but not attended",
        slug: "joined",
        end_at: "2026-10-27T20:30:00.000Z",
        status: "completed",
      }),
      SESSION("someone-else", {
        host_id: "other",
        title: "Not yours",
        slug: "not-yours",
        end_at: "2026-10-27T19:00:00.000Z",
        status: "completed",
      }),
    ];
    const recap = await getLatestPostSessionRecap(
      database() as never,
      "viewer-1",
      new Date("2026-10-27T21:00:00.000Z"),
    );
    expect(recap).toEqual({
      id: "attended-recent",
      title: "Recent played game",
      slug: "recent",
      endAt: "2026-10-26T20:00:00.000Z",
      role: "attended",
      alreadyReviewed: false,
    });
  });

  it("countHostedSessions counts public, non-cancelled, non-QA sessions of every status", async () => {
    const { countHostedSessions } = await import("@/lib/home.functions");
    const read = await countHostedSessions(database() as never);
    // hosted-scheduled, hosted-live, hosted-completed only.
    expect(read.error).toBeNull();
    expect(read.count).toBe(3);
    expect(fixture.selects).toContainEqual({ table: "sessions", head: true, count: "exact" });
  });

  it("counts 1500 qualifying hosted sessions without a 1000-row truncation", async () => {
    fixture.tables.sessions = Array.from({ length: 1500 }, (_, index) => SESSION(`many-${index}`));
    const { countHostedSessions } = await import("@/lib/home.functions");
    const read = await countHostedSessions(database() as never);
    expect(read.error).toBeNull();
    expect(read.count).toBe(1500);
  });

  it("uses the shared QA filter when counting hosted sessions", async () => {
    const { countHostedSessions } = await import("@/lib/home.functions");
    await countHostedSessions(database() as never);
    expect(fixture.tables.sessions.some((row) => row.title === "[QA] smoke bracket")).toBe(true);
    // The database query excludes QA titles using the shared PostgreSQL pattern.
    expect(fixture.filters).toContainEqual({
      table: "sessions",
      column: "title",
      operator: "match",
      value: SESSION_QA_POSTGRES_PATTERN,
    });
    expect(fixture.selects.find((select) => select.table === "sessions")).toEqual({
      table: "sessions",
      head: true,
      count: "exact",
    });
  });

  it("a failed hosted read is an error with no count, never zero", async () => {
    fixture.failTable = "sessions";
    const { countHostedSessions } = await import("@/lib/home.functions");
    const read = await countHostedSessions(database() as never);
    expect(read.error).not.toBeNull();
    expect(read.count).toBeNull();
  });

  it("getHomeFeed exposes hostedSessions for the tile and keeps openSessions for the radar", async () => {
    const { getHomeFeed } = await import("@/lib/home.functions");
    const feed: any = await getHomeFeed({} as any);
    expect(feed.stats.hostedSessions).toBe(3);
    expect(feed.stats.hostedSessionsState).toBeNull();
    // New A90 proof tile has a separate, real attendance-validated number.
    expect(feed.stats.validatedSessions).toBe(2);
    expect(feed.stats.validatedSessionsState).toBeNull();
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
    const read = await countMvpPlayers(database() as never);
    // session awards -> u1, u2; tournament matches -> u2, u3; distinct = 3.
    expect(read.error).toBeNull();
    expect(read.count).toBe(3);
  });

  it("paginates MVP identities beyond the 1000-row cap before deduplicating", async () => {
    fixture.tables.session_mvp_awards = Array.from({ length: 1500 }, (_, index) => ({
      id: `award-${index}`,
      user_id: `player-${index}`,
    }));
    fixture.tables.tournament_matches = [{ id: "same-player", mvp_user_id: "player-1499" }];
    const { countMvpPlayers } = await import("@/lib/home.functions");
    const read = await countMvpPlayers(database() as never);
    expect(read.error).toBeNull();
    expect(read.count).toBe(1500);
  });

  it("countMvpPlayers never counts raw league MVP votes", async () => {
    const { countMvpPlayers } = await import("@/lib/home.functions");
    const read = await countMvpPlayers(database() as never);
    expect(fixture.queried).not.toContain("league_mvp_votes");
    expect(read.count).not.toBe(3 + 3);
  });

  it("a failed award read is an error with no count, never zero", async () => {
    fixture.failTable = "session_mvp_awards";
    const { countMvpPlayers } = await import("@/lib/home.functions");
    const read = await countMvpPlayers(database() as never);
    expect(read.error).not.toBeNull();
    expect(read.count).toBeNull();
  });

  it("getHomeFeed exposes the distinct MVP count despite public RLS denial", async () => {
    const denied: any = await database("anon").from("session_mvp_awards").select("id", { count: "exact", head: true });
    expect(denied.error?.code).toBe("42501");
    const { getHomeFeed } = await import("@/lib/home.functions");
    const feed: any = await getHomeFeed({} as any);
    expect(feed.stats.mvps).toBe(3);
  });
});

describe("Home tile wiring (spec 021 FR-003: app-wide public count, never personal)", () => {
  const ROOT = join(__dirname, "..", "..");
  const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

  it("the sessions tile is fed from verified attendance, not hosted/open/personal counts", () => {
    const route = read("src/routes/_tabs.index.tsx");
    expect(route).toContain("<GlobalProofTiles sessions={stats?.validatedSessions}");
    expect(route).not.toMatch(/<GlobalProofTiles sessions=\{stats\?\.openSessions\}/);
    expect(route).not.toMatch(/<GlobalProofTiles sessions=\{stats\?\.sessions\}/);
  });
});

/**
 * SB-F P1 — `session_reviews.reviewer_id` is NOT granted to `authenticated`
 * (migration 20261022097000 column allowlist), so the recap's "already
 * reviewed" flag cannot be read with the viewer's token. It is read with the
 * service role, AFTER proving the caller attended that session, and only a
 * boolean comes back.
 */
describe("SB-F · recap review flag is server-side and attendance-gated", () => {
  type AdminState = {
    participant: Row | null;
    review: Row | null;
    reviewError?: unknown;
    reads: string[];
  };

  function fakeAdmin(state: AdminState) {
    return {
      from(table: string) {
        state.reads.push(table);
        const query: any = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () =>
            table === "session_participants"
              ? { data: state.participant, error: null }
              : { data: state.review, error: state.reviewError ?? null },
        };
        return query;
      },
    };
  }

  it("does not read session_reviews at all when the caller did not attend", async () => {
    const { callerHasReviewedSession } = await import("@/lib/home.functions");
    for (const participant of [
      null,
      { status: "joined", attended_at: null },
      { status: "attended", attended_at: null },
    ]) {
      const state: AdminState = {
        participant,
        review: { id: "review-1", reviewer_id: "viewer" },
        reads: [],
      };
      const result = await callerHasReviewedSession(fakeAdmin(state), "session-1", "viewer");
      expect(result).toEqual({ reviewed: false, error: null });
      // Authorization proof runs first: no review row is fetched without attendance.
      expect(state.reads).toEqual(["session_participants"]);
    }
  });

  it("returns only a boolean for an attendee's own review row", async () => {
    const { callerHasReviewedSession } = await import("@/lib/home.functions");
    const state: AdminState = {
      participant: { status: "attended", attended_at: "2026-10-26T19:00:00Z" },
      review: { id: "review-1", reviewer_id: "viewer" },
      reads: [],
    };
    const result = await callerHasReviewedSession(fakeAdmin(state), "session-1", "viewer");
    expect(result).toEqual({ reviewed: true, error: null });
    expect(state.reads).toEqual(["session_participants", "session_reviews"]);
    // Minimal response: no reviewer identity, no review body.
    expect(Object.keys(result).sort()).toEqual(["error", "reviewed"]);

    const none: AdminState = {
      participant: { status: "attended", attended_at: "2026-10-26T19:00:00Z" },
      review: null,
      reads: [],
    };
    expect(await callerHasReviewedSession(fakeAdmin(none), "session-1", "viewer")).toEqual({
      reviewed: false,
      error: null,
    });
  });

  it("surfaces a read error so the card is omitted instead of inviting a duplicate review", async () => {
    const { callerHasReviewedSession } = await import("@/lib/home.functions");
    const state: AdminState = {
      participant: { status: "attended", attended_at: "2026-10-26T19:00:00Z" },
      review: null,
      reviewError: { message: "boom" },
      reads: [],
    };
    const result = await callerHasReviewedSession(fakeAdmin(state), "session-1", "viewer");
    expect(result.error).not.toBeNull();
    expect(result.reviewed).toBe(false);
  });

  it("the recap never reads session_reviews with the viewer's token client", () => {
    const src = readFileSync(join(__dirname, "..", "lib", "home.functions.ts"), "utf8");
    // Exactly one session_reviews read exists, and it belongs to the
    // service-role helper (the viewer client `sb` is only used for sessions
    // and session_participants, both RLS-scoped to the caller).
    expect(src.split('.from("session_reviews")').length - 1).toBe(1);
    const helper = src.slice(
      src.indexOf("export async function callerHasReviewedSession"),
      src.indexOf("export async function getLatestPostSessionRecap"),
    );
    expect(helper).toContain('.from("session_reviews")');
    expect(helper).toMatch(/\.eq\("reviewer_id", userId\)/);
    const recap = src.slice(
      src.indexOf("export async function getLatestPostSessionRecap"),
      src.indexOf("export const getHomeFeed"),
    );
    expect(recap).not.toContain('.from("session_reviews")');
    expect(recap).toContain("supabaseAdmin");
    // No authenticated projection of reviewer_id anywhere in the feed module.
    expect(src).not.toMatch(/select\([^)]*reviewer_id/);
  });
});

describe("SB-F · the home section deadline omits, never guesses", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("an over-budget read resolves to the omission fallback", async () => {
    vi.useFakeTimers();
    const { withDeadline } = await import("@/lib/home.functions");
    const never = new Promise<number | null>(() => {});
    const raced = withDeadline<number | null>("mvps_total", never, null);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(raced).resolves.toBeNull();
  });

  it("a read that answers inside the budget keeps its real value", async () => {
    vi.useFakeTimers();
    const { withDeadline } = await import("@/lib/home.functions");
    await expect(withDeadline<number | null>("mvps_total", Promise.resolve(42), null)).resolves.toBe(42);
  });

  it("a rejected read degrades to the fallback instead of throwing", async () => {
    const { withDeadline } = await import("@/lib/home.functions");
    await expect(withDeadline<number | null>("mvps_total", Promise.reject(new Error("boom")), null)).resolves.toBeNull();
  });
});
