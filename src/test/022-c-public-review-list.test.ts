/**
 * Phase C re-review (Major) — listPublicSessionReviews reads with the service role, so it
 * is itself the privacy gate. A private (or unknown) session's reviews must never be
 * listed, even to someone who has the session id; a public session lists only visible +
 * consented rows with a fixed column list (no reviewer id, email or IP hash).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  visibility: "public" as string | null,
  sessionFound: true,
  reviews: [] as Array<Record<string, unknown>>,
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
}));

function builder(table: string) {
  const filters: Array<[string, unknown]> = [];
  const api: any = {
    select: (...args: unknown[]) => {
      state.calls.push({ table, method: "select", args });
      return api;
    },
    eq: (column: string, value: unknown) => {
      filters.push([column, value]);
      state.calls.push({ table, method: "eq", args: [column, value] });
      return api;
    },
    order: () => api,
    limit: () => api,
    maybeSingle: async () => ({
      data: table === "sessions" && state.sessionFound ? { visibility: state.visibility } : null,
      error: null,
    }),
    then: (resolve: (v: unknown) => unknown) =>
      resolve({
        data: state.reviews.filter((row) => filters.every(([k, v]) => k === "session_id" || row[k] === v)),
        error: null,
      }),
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
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => null, getRequestIP: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/turnstile.functions", () => ({ verifyTurnstile: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => builder(table) },
}));

const SESSION = "11111111-1111-4111-8111-111111111111";
const visibleVerified = {
  id: "r1",
  stars: 5,
  tags: [],
  review_text: "Great run",
  created_at: "2026-10-22T12:00:00Z",
  host_reply: null,
  host_replied_at: null,
  reviewer_kind: "verified",
  verified_attendance: true,
  guest_name: null,
  status: "visible",
  consent_public: true,
};

async function list() {
  const { listPublicSessionReviews } = await import("@/lib/session-reviews.functions");
  return (listPublicSessionReviews as unknown as (o: unknown) => Promise<any>)({
    data: { session_id: SESSION },
  });
}

beforeEach(() => {
  state.visibility = "public";
  state.sessionFound = true;
  state.reviews = [visibleVerified];
  state.calls = [];
});

describe("listPublicSessionReviews — privacy gate", () => {
  it("lists visible, consented reviews of a public session", async () => {
    const out = await list();
    expect(out.reviews).toHaveLength(1);
    expect(out.aggregateRating.reviewCount).toBe(1);
    const reviewSelect = state.calls.find((c) => c.table === "session_reviews" && c.method === "select");
    const cols = String(reviewSelect?.args[0]);
    for (const secret of ["reviewer_id", "guest_email_hash", "ip_hash", "moderated_by", "moderation_reason"]) {
      expect(cols).not.toContain(secret);
    }
    expect(state.calls).toContainEqual({ table: "session_reviews", method: "eq", args: ["status", "visible"] });
    expect(state.calls).toContainEqual({ table: "session_reviews", method: "eq", args: ["consent_public", true] });
  });

  it.each(["private", "unlisted", null])("returns nothing for a %s session and never reads its reviews", async (vis) => {
    state.visibility = vis;
    const out = await list();
    expect(out.reviews).toEqual([]);
    expect(out.aggregateRating.reviewCount).toBe(0);
    expect(state.calls.some((c) => c.table === "session_reviews")).toBe(false);
  });

  it("returns nothing when the session does not exist", async () => {
    state.sessionFound = false;
    const out = await list();
    expect(out.reviews).toEqual([]);
    expect(state.calls.some((c) => c.table === "session_reviews")).toBe(false);
  });
});
