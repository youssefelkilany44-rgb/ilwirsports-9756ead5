import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    const matches = (row: Record<string, unknown>) => filters.every((f) => f(row));
    const query: any = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        filters.push((row) => row[column] === value);
        return query;
      },
      in: (column: string, value: unknown[]) => {
        filters.push((row) => value.includes(row[column]));
        return query;
      },
      maybeSingle: async () => ({ data: rowsFor(table).find(matches) ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) => {
        const data = rowsFor(table).filter(matches);
        return Promise.resolve({ data, count: data.length, error: null }).then(resolve, reject);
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

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
// The session ends at 21:00 Malaysia time (13:00 UTC).
const END = Date.UTC(2026, 10, 7, 13, 0);
const OPEN_LABEL = "7 Nov 2026, 21:00 MYT";
const sessionId = "11111111-1111-4111-8111-111111111023";
const reviewUrl = "https://ilwirsports.app/session/saturday-futsal/review";
const context = {
  isAuthenticated: () => true,
  getUserId: () => "host-023",
} as any;
const EMOJI = /\p{Extended_Pictographic}/u;

function seed(overrides: Record<string, unknown> = {}) {
  h.session = {
    id: sessionId,
    title: "Saturday Futsal",
    slug: "saturday-futsal",
    host_id: "host-023",
    status: "completed",
    end_at: new Date(END).toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  seed();
  h.participants = [];
  h.reviews = [];
  h.nudge.mockReset().mockResolvedValue({ ok: true, notified: 2, capReached: false });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("get_session_review_link: before, during and after the session", () => {
  it("before the session ends: no link yet, and it says when reviews open", async () => {
    vi.setSystemTime(END - HOUR);
    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);

    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      session_id: sessionId,
      title: "Saturday Futsal",
      review_status: "not_open",
      reviews_open_at: new Date(END).toISOString(),
      reviews_open_label: OPEN_LABEL,
      review_url: null,
      whatsapp_text: null,
    });
    expect(result.structuredContent.message).toContain(OPEN_LABEL);
    expect(result.structuredContent.message).toMatch(/when the session ends/i);
  });

  it("after the session ends: the title, the review link and a one-line WhatsApp message with XP", async () => {
    vi.setSystemTime(END + 2 * HOUR);
    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);
    const out = result.structuredContent;

    expect(out).toMatchObject({ review_status: "open", title: "Saturday Futsal", review_url: reviewUrl });
    expect(out.whatsapp_text).toContain(reviewUrl);
    expect(out.whatsapp_text).toContain("Saturday Futsal");
    expect(out.whatsapp_text).toContain("Thanks for joining");
    expect(out.whatsapp_text).toMatch(/not proof of attendance/i);
    expect(out.whatsapp_text).not.toMatch(/[\r\n]/);
    expect(out.whatsapp_text).not.toMatch(EMOJI);
    expect(out.whatsapp_url).toBe(`https://wa.me/?text=${encodeURIComponent(out.whatsapp_text)}`);
  });

  it("after the 14-day window: no link, and it says reviews closed", async () => {
    vi.setSystemTime(END + 15 * DAY);
    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);

    expect(result.structuredContent).toMatchObject({ review_status: "closed", review_url: null, whatsapp_text: null });
    expect(result.structuredContent.message).toMatch(/closed/i);
  });

  it("a cancelled session has no review link at any time", async () => {
    seed({ status: "cancelled" });
    vi.setSystemTime(END + 2 * HOUR);
    const result: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, context);

    expect(result.structuredContent).toMatchObject({ review_status: "cancelled", review_url: null });
  });

  it("keeps the host-or-participant rule: a stranger still gets the not-found error", async () => {
    vi.setSystemTime(END + 2 * HOUR);
    const stranger: any = await (getSessionReviewLink as any).handler(
      { session_id: sessionId },
      { isAuthenticated: () => true, getUserId: () => "stranger-023" } as any,
    );
    expect(stranger.isError).toBe(true);
    expect(stranger.structuredContent.error.code).toBe("session_not_found");
  });
});

describe("host_request_reviews: before, during and after the session", () => {
  it("before the session ends: sends nothing and says when reviews open and that the link comes then", async () => {
    vi.setSystemTime(END - HOUR);
    const result: any = await (hostRequestReviews as any).handler({ session_id: sessionId }, context);

    expect(h.nudge).not.toHaveBeenCalled();
    expect(result.structuredContent).toMatchObject({
      ok: false,
      reason: "reviews_not_open_yet",
      title: "Saturday Futsal",
      reviews_open_label: OPEN_LABEL,
      review_url: null,
      whatsapp_text: null,
    });
    expect(result.structuredContent.message).toContain(OPEN_LABEL);
    expect(result.structuredContent.message).toMatch(/link will be available then/i);
  });

  it("after the session ends: sends the reminders and returns the title, the link and the WhatsApp text", async () => {
    vi.setSystemTime(END + 2 * HOUR);
    const result: any = await (hostRequestReviews as any).handler({ session_id: sessionId }, context);

    expect(h.nudge).toHaveBeenCalledWith({ sessionId, userId: "host-023", supabase: expect.any(Object) });
    expect(result.structuredContent).toMatchObject({
      ok: true,
      notified: 2,
      title: "Saturday Futsal",
      review_status: "open",
      review_url: reviewUrl,
    });
    const text = result.structuredContent.whatsapp_text as string;
    expect(text).toContain(reviewUrl);
    expect(text).toContain("Thanks for joining");
    expect(text).toMatch(/not proof of attendance/i);
    expect(text).not.toMatch(/[\r\n]/);
  });

  it("after the 14-day window: an error that says reviews closed, and no reminder is sent", async () => {
    vi.setSystemTime(END + 15 * DAY);
    const result: any = await (hostRequestReviews as any).handler({ session_id: sessionId }, context);

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("review_window_closed");
    expect(h.nudge).not.toHaveBeenCalled();
  });

  it("stays host-only: another user gets the forbidden error and no reminder", async () => {
    vi.setSystemTime(END + 2 * HOUR);
    const other: any = await (hostRequestReviews as any).handler(
      { session_id: sessionId },
      { isAuthenticated: () => true, getUserId: () => "someone-else" } as any,
    );
    expect(other.isError).toBe(true);
    expect(other.structuredContent.error.code).toBe("forbidden");
    expect(h.nudge).not.toHaveBeenCalled();
  });
});
