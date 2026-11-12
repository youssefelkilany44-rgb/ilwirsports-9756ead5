/* eslint-disable @typescript-eslint/no-explicit-any -- test fakes for the PostgREST builder and the auth context mirror the loose client shape */
/**
 * 023 — server behaviour of the review and claim functions, with the Supabase clients faked.
 *
 * - submitSessionReview: a joined-only viewer goes to submit_member_session_review; a verified viewer
 *   goes to submit_session_review; every refusal is raised BEFORE an RPC is sent; RPC errors surface.
 * - getSessionReviewState: returns kind and claimedAttendance.
 * - getSessionAttendanceClaims: host or staff only; returns user ids for that one session and nothing else.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  rpcError: null as null | { message: string },
  readErrors: {} as Record<string, { message: string } | undefined>,
  pageOverride: null as null | { table: string; rows: Array<Record<string, unknown>> },
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    let validator: ((d: unknown) => unknown) | null = null;
    const chain: any = {
      inputValidator: (v: (d: unknown) => unknown) => {
        validator = v;
        return chain;
      },
      middleware: () => chain,
      handler: (fn: any) => async (args: any) => {
        const parsed = validator ? validator(args?.data) : args?.data;
        return fn({ ...args, data: parsed, context: args?.context ?? {} });
      },
    };
    return chain;
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: () => undefined,
  getRequestIP: () => null,
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));

vi.mock("@/lib/turnstile.functions", () => ({
  verifyTurnstile: async () => ({ ok: true }),
}));

vi.mock("@/lib/recap-auto.server", () => ({
  buildAutoRecapOnSessionEnd: () => ({
    sessionId: "x",
    url: "https://ilwirsports.app/x",
    qualifiesForIndex: false,
    eligible: false,
    summary: { writeUpWords: 0 },
  }),
  pingIndexNowForRecap: async () => ({ pinged: false }),
}));

// A small chainable fake of the PostgREST builder: eq filters, maybeSingle, and await.
vi.mock("@/integrations/supabase/client.server", () => {
  function builder(table: string) {
    const filters: Array<[string, unknown]> = [];
    let single = false;
    let range: [number, number] | null = null;
    const run = () => {
      const source = h.pageOverride?.table === table ? h.pageOverride.rows : (h.tables[table] ?? []);
      const matchingRows = source.filter((row) =>
        filters.every(([c, v]) =>
          Array.isArray(v) ? v.includes(row[c]) : row[c] === v,
        ),
      );
      const rows = range ? matchingRows.slice(range[0], range[1] + 1) : matchingRows;
      if (h.readErrors[table]) return { data: null, error: h.readErrors[table] };
      return single
        ? { data: rows[0] ?? null, error: null }
        : { data: rows, error: null, count: rows.length };
    };
    const api: any = {
      select: () => api,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return api;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push([col, vals]);
        return api;
      },
      range: (from: number, to: number) => {
        range = [from, to];
        return api;
      },
      order: () => api,
      limit: () => api,
      maybeSingle: () => {
        single = true;
        return api;
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return api;
  }
  return { supabaseAdmin: { from: (table: string) => builder(table) } };
});

import { getSessionReviewState, submitSessionReview } from "@/lib/session-reviews.functions";
import { getSessionAttendanceClaims } from "@/lib/session-attendance-claims.functions";

const HOST = "11111111-1111-4111-8111-111111111111";
const VIEWER = "22222222-2222-4222-8222-222222222222";
const OTHER_PLAYER = "33333333-3333-4333-8333-333333333333";
const THIRD_PLAYER = "44444444-4444-4444-8444-444444444444";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SESSION_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ENDED = new Date(Date.now() - 2 * 86400000).toISOString();
const STAMP = new Date(Date.now() - 2 * 86400000 - 5 * 60000).toISOString();

type Seed = {
  hostId?: string;
  endAt?: string;
  status?: string | null;
  attendedAt?: string | null;
  reviewed?: boolean;
  claimed?: boolean;
};

function seed({
  hostId = HOST,
  endAt = ENDED,
  status = null,
  attendedAt = null,
  reviewed = false,
  claimed = false,
}: Seed = {}) {
  h.tables = {
    sessions: [
      { id: SESSION, host_id: hostId, end_at: endAt, title: "Test session", visibility: "public" },
    ],
    session_participants:
      status === null
        ? []
        : [{ session_id: SESSION, user_id: VIEWER, status, attended_at: attendedAt }],
    session_reviews: reviewed
      ? [
          {
            id: "review-1",
            session_id: SESSION,
            reviewer_id: VIEWER,
            status: "pending",
            consent_public: true,
          },
        ]
      : [],
    session_attendance_claims: claimed
      ? [{ id: "claim-1", session_id: SESSION, user_id: VIEWER, review_id: "review-1" }]
      : [],
    gallery_photos: [],
  };
}

function userClient(staffRoles: string[] = []) {
  return {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      h.rpcCalls.push({ fn, args });
      if (fn === "has_role") return { data: staffRoles.includes(String(args._role)), error: null };
      if (h.rpcError) return { data: null, error: h.rpcError };
      return { data: "99999999-9999-4999-8999-999999999999", error: null };
    },
  };
}

const reviewRpcs = () => h.rpcCalls.filter((c) => c.fn !== "has_role");

const reviewInput = {
  session_id: SESSION,
  stars: 4,
  tags: ["fair"],
  review_text: "Good session, well run.",
  consent_public: true,
};

async function submitAs(userId: string | null) {
  return submitSessionReview({
    data: reviewInput,
    context: { supabase: userClient(), userId },
  } as any);
}

beforeEach(() => {
  h.rpcCalls = [];
  h.rpcError = null;
  h.readErrors = {};
  h.pageOverride = null;
});

describe("viewer membership is independent of the roster", () => {
  it("returns only the authenticated viewer's status beyond 1000 other participants", async () => {
    seed({ status: "joined" });
    h.tables.session_participants.unshift(...Array.from({ length: 1001 }, (_, i) => ({ session_id: SESSION, user_id: `other-${i}`, status: "waitlist" })));
    const state = await getSessionReviewState({ data: { session_id: SESSION }, context: { userId: VIEWER } } as any);
    expect(state?.viewerMembership).toBe("joined");
    expect(JSON.stringify(state)).not.toContain("other-1000");
  });
  it("fails closed when the viewer membership read fails", async () => {
    seed({ status: "joined" });
    h.readErrors.session_participants = { message: "read failed" };
    await expect(getSessionReviewState({ data: { session_id: SESSION }, context: { userId: VIEWER } } as any)).rejects.toThrow("read failed");
  });
});

describe("submitSessionReview routes by the viewer's kind", () => {
  it("sends a joined-only viewer to submit_member_session_review, never the verified RPC", async () => {
    seed({ status: "joined" });
    await expect(submitAs(VIEWER)).resolves.toMatchObject({ ok: true, kind: "member" });

    expect(reviewRpcs().map((c) => c.fn)).toEqual(["submit_member_session_review"]);
    expect(reviewRpcs()[0].args).toEqual({
      _session_id: SESSION,
      _stars: 4,
      _tags: ["fair"],
      _review_text: "Good session, well run.",
      _consent_public: true,
    });
  });

  it("sends a QR-stamped viewer to submit_session_review", async () => {
    seed({ status: "attended", attendedAt: STAMP });
    await expect(submitAs(VIEWER)).resolves.toMatchObject({ ok: true, kind: "verified" });

    expect(reviewRpcs().map((c) => c.fn)).toEqual(["submit_session_review"]);
  });

  it("allows waitlisted member feedback but never grants verified attendance", async () => {
    seed({ status: "waitlist" });
    await expect(submitAs(VIEWER)).resolves.toMatchObject({ ok: true, kind: "member", attendanceClaimed: false });
    expect(reviewRpcs().map((c) => c.fn)).toEqual(["submit_member_session_review"]);
  });

  it("treats attended-without-stamp as unverified moderated member feedback", async () => {
    seed({ status: "attended", attendedAt: null });
    await expect(submitAs(VIEWER)).resolves.toMatchObject({ ok: true, kind: "member", attendanceClaimed: false });
    expect(reviewRpcs().map((c) => c.fn)).toEqual(["submit_member_session_review"]);
  });

  it("refuses a host before any RPC is sent", async () => {
    seed({ hostId: VIEWER, status: "joined" });
    await expect(submitAs(VIEWER)).rejects.toThrow(/host_cannot_review_own_session/);
    expect(reviewRpcs()).toEqual([]);
  });

  it("refuses a second review before any RPC is sent", async () => {
    seed({ status: "joined", reviewed: true });
    await expect(submitAs(VIEWER)).rejects.toThrow(/already_reviewed/);
    expect(reviewRpcs()).toEqual([]);
  });

  it("refuses a session that has not ended before any RPC is sent", async () => {
    seed({ status: "joined", endAt: new Date(Date.now() + 86400000).toISOString() });
    await expect(submitAs(VIEWER)).rejects.toThrow(/session_not_ended/);
    expect(reviewRpcs()).toEqual([]);
  });

  it("surfaces the database's refusal rather than swallowing it", async () => {
    seed({ status: "joined" });
    h.rpcError = { message: "review_window_closed" };
    await expect(submitAs(VIEWER)).rejects.toThrow(/review_window_closed/);
  });

  it("refuses a signed-out caller", async () => {
    seed({ status: "joined" });
    await expect(submitAs(null)).rejects.toThrow(/authentication_required/);
    expect(reviewRpcs()).toEqual([]);
  });

  it("refuses a session that does not exist", async () => {
    seed({ status: "joined" });
    h.tables.sessions = [];
    await expect(submitAs(VIEWER)).rejects.toThrow(/session_not_found/);
    expect(reviewRpcs()).toEqual([]);
  });
});

describe("getSessionReviewState returns kind and claimedAttendance", () => {
  const read = (userId: string | null = VIEWER) =>
    getSessionReviewState({
      data: { session_id: SESSION },
      context: { supabase: userClient(), userId },
    } as any);

  it("host receives joined-versus-reviewed aggregates without reviewer identifiers", async () => {
    seed();
    h.tables.session_participants = [
      { session_id: SESSION, user_id: HOST, status: "attended", moderation_status: "active" },
      { session_id: SESSION, user_id: VIEWER, status: "joined", moderation_status: "active" },
      { session_id: SESSION, user_id: OTHER_PLAYER, status: "attended", moderation_status: "active" },
      { session_id: SESSION, user_id: THIRD_PLAYER, status: "joined", moderation_status: "blocked" },
    ];
    h.tables.session_reviews = [
      { session_id: SESSION, reviewer_id: VIEWER },
      { session_id: SESSION, reviewer_id: THIRD_PLAYER },
      { session_id: SESSION, reviewer_id: null },
    ];

    const result = await read(HOST);
    expect(result).toMatchObject({
      hostReviewProgress: { joinedCount: 2, reviewedCount: 1 },
    });
    expect(JSON.stringify(result)).not.toContain(VIEWER);
    expect(JSON.stringify(result)).not.toContain(OTHER_PLAYER);
  });

  it("does not include host-only counts in a player response", async () => {
    seed({ status: "joined" });
    const result = await read(VIEWER);
    expect(result).not.toHaveProperty("hostReviewProgress");
  });

  it("does not return partial aggregates on a failed read", async () => {
    seed();
    h.readErrors.session_reviews = { message: "read failed" };
    expect(await read(HOST)).toMatchObject({ hostReviewProgress: null });
  });

  it("paginates complete counts, but fails closed when the maximum page count is reached", async () => {
    seed();
    const participantRows = Array.from({ length: 501 }, (_, i) => ({
      session_id: SESSION,
      user_id: `player-${i}`,
      status: "joined",
      moderation_status: "active",
    }));
    const reviewRows = participantRows.slice(0, 500).map((row) => ({
      session_id: SESSION,
      reviewer_id: row.user_id,
    }));
    h.pageOverride = { table: "session_participants", rows: participantRows };
    h.tables.session_reviews = reviewRows;
    expect(await read(HOST)).toMatchObject({ hostReviewProgress: { joinedCount: 501, reviewedCount: 500 } });

    h.pageOverride = {
      table: "session_reviews",
      rows: Array.from({ length: 10000 }, (_, i) => ({ session_id: SESSION, reviewer_id: `r-${i}` })),
    };
    expect(await read(HOST)).toMatchObject({ hostReviewProgress: null });
  });

  it("a joined player is a member reviewer with no claim yet", async () => {
    seed({ status: "joined" });
    await expect(read()).resolves.toMatchObject({
      canReview: true,
      kind: "member",
      alreadyReviewed: false,
      claimedAttendance: false,
      isHost: false,
    });
  });

  it("a joined player whose review made a claim reports claimedAttendance", async () => {
    seed({ status: "joined", reviewed: true, claimed: true });
    await expect(read()).resolves.toMatchObject({
      canReview: false,
      kind: null,
      alreadyReviewed: true,
      claimedAttendance: true,
    });
  });

  it("a QR-stamped player is a verified reviewer and has no claim", async () => {
    seed({ status: "attended", attendedAt: STAMP });
    await expect(read()).resolves.toMatchObject({
      canReview: true,
      kind: "verified",
      claimedAttendance: false,
    });
  });

  it("waitlisted accounts can give feedback but cannot claim attendance without joining", async () => {
    seed({ status: "waitlist" });
    await expect(read()).resolves.toMatchObject({
      canReview: true, kind: "member", viewerMembership: "waitlist",
      claimedAttendance: false,
    });
  });

  it("returns null for a signed-out viewer", async () => {
    seed({ status: "joined" });
    await expect(read(null)).resolves.toBeNull();
  });
});

describe("getSessionAttendanceClaims: host or staff only, one session, ids only", () => {
  beforeEach(() => {
    h.tables = {
      sessions: [
        { id: SESSION, host_id: HOST },
        { id: SESSION_2, host_id: HOST },
      ],
      session_attendance_claims: [
        {
          session_id: SESSION,
          user_id: VIEWER,
          review_id: "r1",
          review_text: "private text",
          reviewer_email: "x@y.z",
        },
        { session_id: SESSION, user_id: OTHER_PLAYER, review_id: "r2" },
        { session_id: SESSION_2, user_id: THIRD_PLAYER, review_id: "r3" },
      ],
    };
  });

  const call = (userId: string | null, staffRoles: string[] = []) =>
    getSessionAttendanceClaims({
      data: { session_id: SESSION },
      context: { supabase: userClient(staffRoles), userId },
    } as any);

  it("returns the host the user ids for that session only", async () => {
    const result = await call(HOST);
    expect([...result.userIds].sort()).toEqual([VIEWER, OTHER_PLAYER].sort());
    expect(result.userIds).not.toContain(THIRD_PLAYER);
  });

  it("returns only userIds: no review text, reviewer email or review id", async () => {
    const result = await call(HOST);
    expect(Object.keys(result)).toEqual(["userIds"]);
    expect(JSON.stringify(result)).not.toMatch(/private text|x@y\.z|r1/);
  });

  it("lets staff read it for any session", async () => {
    const result = await call(THIRD_PLAYER, ["moderator"]);
    expect([...result.userIds].sort()).toEqual([VIEWER, OTHER_PLAYER].sort());
  });

  it("refuses a player who is neither the host nor staff", async () => {
    await expect(call(VIEWER)).rejects.toThrow(/session_host_only/);
  });

  it("refuses a signed-out caller", async () => {
    await expect(call(null)).rejects.toThrow(/authentication_required/);
  });
});
