/**
 * 022 / lane RV / Phase C W3a — IndexNow after a verified review becomes visible.
 *
 * Proves:
 * - a thin recap NEVER reaches the IndexNow endpoint;
 * - a recap that qualifies pings once, with its canonical UUID URL;
 * - a failing ping is swallowed (best-effort) and never throws into the review action.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  photoCount: 0,
}));

vi.mock("@tanstack/react-start", () => ({
  // Current production gallery helper is wrapped in createServerOnlyFn.
  createServerOnlyFn: (fn: unknown) => fn,
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: any = {
      inputValidator: () => chain,
      middleware: () => chain,
      handler: () => async () => null,
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequestIP: () => undefined,
  getRequestHeader: () => undefined,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/turnstile.functions", () => ({ verifyTurnstile: async () => ({ ok: true }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let rows = [...(h.tables[table] ?? [])];
      const builder: any = {
        select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.head) builder.countOnly = true;
          return builder;
        },
        eq: (col: string, val: unknown) => {
          rows = rows.filter((r) => r[col] === val);
          return builder;
        },
        is: (col: string, val: unknown) => {
          rows = rows.filter((r) => (r[col] ?? null) === val);
          return builder;
        },
        limit: (n: number) => {
          rows = rows.slice(0, n);
          return builder;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => {
          if (builder.countOnly) {
            return resolve({ data: null, error: null, count: h.photoCount });
          }
          return resolve({ data: rows, error: null, count: rows.length });
        },
      };
      return builder;
    },
  },
}));

import { notifyIndexNowIfRecapQualifies } from "@/lib/session-reviews.functions";
import { RECAP_MIN_VERIFIED_REVIEWS, RECAP_MIN_WRITEUP_WORDS } from "@/lib/recap-seo";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const ENDED_AT = "2026-10-20T14:00:00.000Z";

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    title: "KL Futsal Showdown",
    city: "Kuala Lumpur",
    venue_name: "Court 3",
    start_at: "2026-10-20T12:00:00.000Z",
    end_at: ENDED_AT,
    status: "completed",
    visibility: "public",
    recap_text: "",
    ...overrides,
  };
}

// Rows carry every column the production query filters on, so a filter bug fails the test.
function verifiedReviews(count: number) {
  return Array.from({ length: count }, () => ({
    session_id: SESSION_ID,
    stars: 5,
    status: "visible",
    consent_public: true,
    verified_attendance: true,
    reviewer_kind: "verified",
  }));
}

function fetchSpy() {
  return vi.fn(async () => new Response("", { status: 200 }));
}

beforeEach(() => {
  h.tables = {};
  h.photoCount = 0;
});

describe("T184 IndexNow after a verified review becomes visible", () => {
  it("never pings for a thin recap (one verified review, no write-up, no photo)", async () => {
    h.tables = { sessions: [session()], session_reviews: verifiedReviews(1) };
    const fetchImpl = fetchSpy();

    const result = await notifyIndexNowIfRecapQualifies(SESSION_ID, fetchImpl as unknown as typeof fetch);

    expect(result).toEqual({ pinged: false });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never pings for a recap with a long write-up but no photo", async () => {
    const longWriteUp = Array.from({ length: RECAP_MIN_WRITEUP_WORDS }, (_, i) => `word${i}`).join(" ");
    h.tables = { sessions: [session({ recap_text: longWriteUp })], session_reviews: [] };
    const fetchImpl = fetchSpy();

    const result = await notifyIndexNowIfRecapQualifies(SESSION_ID, fetchImpl as unknown as typeof fetch);

    expect(result.pinged).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("pings once with the canonical recap URL when the recap qualifies", async () => {
    h.tables = {
      sessions: [session()],
      session_reviews: verifiedReviews(RECAP_MIN_VERIFIED_REVIEWS),
    };
    const fetchImpl = fetchSpy();

    const result = await notifyIndexNowIfRecapQualifies(SESSION_ID, fetchImpl as unknown as typeof fetch);

    expect(result).toEqual({ pinged: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.urlList).toEqual([`https://ilwirsports.app/sessions/${SESSION_ID}/recap`]);
  });

  it("swallows a network failure and reports no ping instead of throwing", async () => {
    h.tables = {
      sessions: [session()],
      session_reviews: verifiedReviews(RECAP_MIN_VERIFIED_REVIEWS),
    };
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });

    await expect(
      notifyIndexNowIfRecapQualifies(SESSION_ID, fetchImpl as unknown as typeof fetch),
    ).resolves.toEqual({ pinged: false });
  });

  it("never pings for a private session even with enough verified reviews", async () => {
    h.tables = {
      sessions: [session({ visibility: "private" })],
      session_reviews: verifiedReviews(RECAP_MIN_VERIFIED_REVIEWS),
    };
    const fetchImpl = fetchSpy();

    const result = await notifyIndexNowIfRecapQualifies(SESSION_ID, fetchImpl as unknown as typeof fetch);

    expect(result.pinged).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
