import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const state = {
    session: null as Record<string, unknown> | null,
    participants: [] as Array<Record<string, unknown>>,
    reviews: [] as Array<Record<string, unknown>>,
    nudge: vi.fn(),
  };
  const rowsFor = (table: string) => {
    if (table === "sessions") return state.session ? [state.session] : [];
    if (table === "session_participants") return state.participants;
    if (table === "session_reviews") return state.reviews;
    return [];
  };
  const queryBuilder = (table: string) => {
    const filters: Array<{ kind: "eq" | "in"; column: string; value: unknown }> = [];
    let head = false;
    let exactCount = false;
    const matches = (row: Record<string, unknown>) =>
      filters.every((filter) =>
        filter.kind === "eq"
          ? row[filter.column] === filter.value
          : (filter.value as unknown[]).includes(row[filter.column]),
      );
    const query: any = {
      select: (_columns: string, options?: { head?: boolean; count?: string }) => {
        head = options?.head === true;
        exactCount = options?.count === "exact";
        return query;
      },
      eq: (column: string, value: unknown) => {
        filters.push({ kind: "eq", column, value });
        return query;
      },
      in: (column: string, value: unknown[]) => {
        filters.push({ kind: "in", column, value });
        return query;
      },
      maybeSingle: async () => ({ data: rowsFor(table).find(matches) ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) => {
        const data = rowsFor(table).filter(matches);
        return Promise.resolve({
          data: head ? null : data,
          count: exactCount ? data.length : null,
          error: null,
        }).then(resolve, reject);
      },
    };
    return query;
  };
  return Object.assign(state, { queryBuilder });
});

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/lib/routes", () => ({ APP_ORIGIN: "https://ilwirsports.app" }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { message, code } },
  }),
  jsonResult: (structuredContent: unknown) => ({ structuredContent }),
  supabaseForUser: () => ({ from: (table: string) => h.queryBuilder(table) }),
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: async () => ({ ok: false, code: "forbidden" }),
}));
vi.mock("@/lib/session-reviews.nudges.server", () => ({
  requestSessionReviewNudgesForHost: h.nudge,
}));

import getSessionReviewLink from "@/lib/mcp/tools/get-session-review-link";
import hostRequestReviews from "@/lib/mcp/tools/host-request-reviews";

const sessionId = "11111111-1111-4111-8111-111111111023";
const hostId = "44444444-4444-4444-8444-444444444023";
const context = {
  isAuthenticated: () => true,
  getUserId: () => hostId,
  getToken: () => "synthetic-session-review-token",
} as any;

beforeEach(() => {
  h.session = {
    id: sessionId,
    title: "Saturday Futsal",
    slug: "saturday-futsal",
    host_id: hostId,
    end_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    status: "completed",
  };
  h.participants = [];
  h.reviews = [];
  h.nudge.mockReset().mockResolvedValue({ ok: true, notified: 1, capReached: false });
});

describe("Spec 023 MCP session review links", () => {
  it("uses the public slug URL and reports the recap/article readiness reason", async () => {
    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);

    expect(result.structuredContent).toMatchObject({
      review_url: "https://ilwirsports.app/session/saturday-futsal/review",
      recap_url: `https://ilwirsports.app/sessions/${sessionId}/recap`,
      article_status: "not_yet",
      article_status_reason: "needs 3 public reviews, has 0",
    });
    expect(result.structuredContent.whatsapp_text).toContain(
      "https://ilwirsports.app/session/saturday-futsal/review",
    );
  });

  it("falls back to the ID review path only when the slug is null", async () => {
    h.session = {
      id: sessionId,
      title: "Saturday Futsal",
      slug: null,
      host_id: hostId,
      end_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      status: "completed",
    };
    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);

    expect(result.structuredContent.review_url).toBe(
      `https://ilwirsports.app/sessions/${sessionId}/review`,
    );
  });

  it("returns slug review and recap URLs plus the same article status from host reminders", async () => {
    const result: any = await (hostRequestReviews as any).handler({ session_id: sessionId }, context);

    expect(result.structuredContent).toMatchObject({
      ok: true,
      review_url: "https://ilwirsports.app/session/saturday-futsal/review",
      recap_url: `https://ilwirsports.app/sessions/${sessionId}/recap`,
      article_status: "not_yet",
      article_status_reason: "needs 3 public reviews, has 0",
    });
    expect(h.nudge).toHaveBeenCalledWith({
      sessionId,
      userId: hostId,
      supabase: expect.any(Object),
    });
  });

  it("counts only visible, consented, QR-verified reviews toward readiness", async () => {
    h.reviews = [
      {
        id: "visible-public-verified",
        session_id: sessionId,
        status: "visible",
        consent_public: true,
        verified_attendance: true,
        reviewer_kind: "verified",
      },
      { id: "hidden", session_id: sessionId, status: "hidden", consent_public: true, verified_attendance: true },
      { id: "private", session_id: sessionId, status: "visible", consent_public: false, verified_attendance: true },
      { id: "unverified", session_id: sessionId, status: "visible", consent_public: true, verified_attendance: false },
    ];

    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);

    expect(result.structuredContent.article_status).toBe("not_yet");
    expect(result.structuredContent.article_status_reason).toBe("needs 3 public reviews, has 1");
  });

  it("uses the recap index threshold before reporting article creation readiness", async () => {
    h.reviews = Array.from({ length: 3 }, (_, index) => ({
      id: `public-review-${index}`,
      session_id: sessionId,
      status: "visible",
      consent_public: true,
      verified_attendance: true,
      reviewer_kind: "verified",
    }));

    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);

    expect(result.structuredContent.article_status).toBe("ready_to_create");
    expect(result.structuredContent.article_status_reason).toBeNull();
  });
});
