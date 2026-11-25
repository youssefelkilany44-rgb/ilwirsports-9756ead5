import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  authenticated: true,
  staff: true,
  userId: "staff-1",
  session: null as Record<string, unknown> | null,
  reviews: [
    { id: "review-public", session_id: "11111111-1111-4111-8111-111111111111", stars: 5, tags: ["organised"], review_text: "Great session", status: "visible", consent_public: true, reviewer_id: "private-user", host_reply: null, created_at: "2026-10-22T12:00:00Z" },
    { id: "review-hidden", session_id: "11111111-1111-4111-8111-111111111111", stars: 1, tags: [], review_text: "Private", status: "hidden", consent_public: true, reviewer_id: "private-user-2", host_reply: null, created_at: "2026-10-22T11:00:00Z" },
  ] as Array<Record<string, unknown>>,
  article: {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    slug: "real-match-report",
    title: "A Real Match Report",
    excerpt: "An actual recap",
    status: "published",
    published_at: "2026-10-22T12:00:00Z",
    hero_url: "/images/match.jpg",
  } as Record<string, unknown> | null,
  calls: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<Record<string, unknown>>,
  nudge: vi.fn(),
  userDb: null as any,
  adminDb: null as any,
}));

function rowsFor(table: string) {
  if (table === "sessions") return h.session ? [h.session] : [];
  if (table === "session_reviews") return h.reviews;
  if (table === "articles") return h.article ? [h.article] : [];
  return [];
}

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/lib/routes", () => ({ APP_ORIGIN: "https://ilwirsports.app" }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STAFF_ROLES: ["admin", "super_admin", "moderator"],
  requireStaff: async (ctx: any, roles: string[]) => {
    h.calls.push({ kind: "staff_guard", roles });
    if (!ctx.isAuthenticated()) return { ok: false, code: "unauthenticated", error: "Sign in required" };
    if (!h.staff) return { ok: false, code: "forbidden", error: "Staff access required" };
    return { ok: true, userId: ctx.getUserId(), role: "moderator" };
  },
  guardStaffError: (guard: any) => ({
    isError: true,
    content: [{ type: "text", text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
  }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseForUser: () => h.userDb,
  supabaseServiceRole: () => h.adminDb,
  jsonResult: (payload: unknown, key?: string) => ({
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: key ? { [key]: payload } : payload,
  }),
  errorResult: (message: string, code = "tool_error") => ({
    isError: true,
    content: [{ type: "text", text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
  }),
}));
vi.mock("@/lib/session-reviews.nudges.server", () => ({ requestSessionReviewNudgesForHost: h.nudge }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        h.auditRows.push({ table, row });
        return { error: null };
      },
    }),
  }),
}));

const queryBuilder = (table: string) => {
  let filters: Array<[string, unknown, string]> = [];
  const q: any = {
    select: () => q,
    eq: (column: string, value: unknown) => { filters.push([column, value, "eq"]); return q; },
    lte: (column: string, value: unknown) => { filters.push([column, value, "lte"]); return q; },
    order: () => q,
    limit: () => q,
    range: () => q,
    maybeSingle: async () => ({ data: rowsFor(table).find((row) => filters.every(([key, value]) => key === "published_at" && table === "articles" ? String(row[key]) <= String(value) : row[key] === value)) ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => {
      const rows = rowsFor(table).filter((row) => filters.every(([key, value]) =>
        key === "published_at" && table === "articles" ? String(row[key]) <= String(value) : row[key] === value,
      ));
      return Promise.resolve({ data: rows, error: null }).then(resolve);
    },
  };
  return q;
};

h.userDb = {
  // Phase C: public reads (reviews, articles) run under RLS as the calling user.
  from: (table: string) => { h.calls.push({ kind: "from", table }); return queryBuilder(table); },
  rpc: async (name: string, args: Record<string, unknown>) => {
    h.calls.push({ kind: "rpc", name, args });
    return { data: null, error: null };
  },
};
h.adminDb = { from: (table: string) => { h.calls.push({ kind: "from", table }); h.calls.push({ kind: "service_role_from", table }); return queryBuilder(table); } };

import getSessionReviews from "@/lib/mcp/tools/get-session-reviews";
import hostRequestReviews from "@/lib/mcp/tools/host-request-reviews";
import adminReviewsModerate from "@/lib/mcp/tools/admin-reviews-moderate";
import shareArticle from "@/lib/mcp/tools/share-article";
import adminArticleCommentsModerate from "@/lib/mcp/tools/admin-article-comments-moderate";
import { wrapTool } from "@/lib/mcp/_telemetry";

const sessionId = "11111111-1111-4111-8111-111111111111";
const ctx = {
  isAuthenticated: () => h.authenticated,
  getUserId: () => h.userId,
  getToken: () => "test-token",
} as any;

afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  h.authenticated = true;
  h.staff = true;
  h.userId = "staff-1";
  h.session = {
    id: sessionId,
    title: "Host review session",
    slug: "host-review-session",
    host_id: "staff-1",
    end_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    status: "completed",
  };
  h.calls = [];
  h.auditRows = [];
  h.nudge.mockReset().mockResolvedValue({ ok: true, notified: 1, capReached: false });
  h.article = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    slug: "real-match-report",
    title: "A Real Match Report",
    excerpt: "An actual recap",
    status: "published",
    published_at: "2026-10-22T12:00:00Z",
    hero_url: "/images/match.jpg",
  };
});

describe("T147 content MCP tools", () => {
  it("returns only public, consented reviews without reviewer identity", async () => {
    const result: any = await (getSessionReviews as any).handler({ session_id: sessionId, limit: 20 }, ctx);

    expect(result.structuredContent.reviews).toHaveLength(1);
    expect(result.structuredContent.reviews[0]).toMatchObject({ id: "review-public", stars: 5 });
    expect(result.structuredContent.reviews[0]).not.toHaveProperty("reviewer_id");
    expect(h.calls).toContainEqual({ kind: "from", table: "session_reviews" });
  });

  it("public reads (reviews, article share) never use the service role (Phase C review finding R5)", async () => {
    await (getSessionReviews as any).handler({ session_id: sessionId, limit: 20 }, ctx);
    await (shareArticle as any).handler({ slug: "real-match-report" }, ctx);
    expect(h.calls).not.toContainEqual(expect.objectContaining({ kind: "service_role_from" }));
  });

  it("refuses unauthenticated review requests and delegates host-owned sends to the capped path", async () => {
    h.authenticated = false;
    const denied = await (hostRequestReviews as any).handler({ session_id: sessionId }, ctx);
    expect(denied.isError).toBe(true);
    expect(h.nudge).not.toHaveBeenCalled();

    h.authenticated = true;
    const sent = await (hostRequestReviews as any).handler({ session_id: sessionId }, ctx);
    expect(sent.structuredContent).toMatchObject({ ok: true, notified: 1 });
    expect(h.nudge).toHaveBeenCalledWith({ sessionId, userId: "staff-1", supabase: expect.any(Object) });
  });

  it("requires staff for review moderation and sends status changes through the audited RPC", async () => {
    h.staff = false;
    const denied = await (adminReviewsModerate as any).handler({ action: "hide", review_id: "review-public", reason: "reported conduct" }, ctx);
    expect(denied.structuredContent.error.code).toBe("forbidden");
    expect(h.calls.some((call) => call.kind === "rpc")).toBe(false);

    h.staff = true;
    const changed = await (adminReviewsModerate as any).handler({ action: "hide", review_id: "review-public", reason: "reported conduct" }, ctx);
    expect(changed.structuredContent).toMatchObject({ moderated: true, review_id: "review-public", status: "hidden" });
    expect(h.calls).toContainEqual({ kind: "rpc", name: "moderate_session_review", args: { _review_id: "review-public", _status: "hidden", _reason: "reported conduct" } });
  });

  it("shares only published articles and returns OG plus WhatsApp, Instagram, and X links", async () => {
    const result: any = await (shareArticle as any).handler({ slug: "real-match-report" }, ctx);
    expect(result.structuredContent.article_url).toBe("https://ilwirsports.app/blog/real-match-report");
    expect(result.structuredContent.og_image).toBe("https://ilwirsports.app/images/match.jpg");
    expect(result.structuredContent.links).toMatchObject({
      whatsapp: expect.stringContaining("wa.me"),
      instagram: expect.stringContaining("instagram"),
      x: expect.stringContaining("intent"),
    });

    h.article = { ...h.article!, status: "draft" };
    const draft = await (shareArticle as any).handler({ slug: "real-match-report" }, ctx);
    expect(draft.isError).toBe(true);
  });

  it("requires staff, a reason, and the comment moderation authority", async () => {
    h.staff = false;
    const denied = await (adminArticleCommentsModerate as any).handler({ action: "hide", comment_id: "comment-1", reason: "spam report" }, ctx);
    expect(denied.structuredContent.error.code).toBe("forbidden");

    h.staff = true;
    const changed = await (adminArticleCommentsModerate as any).handler({ action: "hide", comment_id: "comment-1", reason: "spam report" }, ctx);
    expect(changed.structuredContent).toMatchObject({ moderated: true, comment_id: "comment-1", status: "hidden" });
    expect(h.calls).toContainEqual({ kind: "rpc", name: "moderate_article_comment", args: { _comment_id: "comment-1", _status: "hidden", _reason: "spam report" } });
  });

  it("records tool calls through the existing MCP telemetry wrapper", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role");
    const audited = wrapTool(getSessionReviews as any);

    await audited.handler({ session_id: sessionId, limit: 20 }, ctx);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(h.auditRows).toContainEqual(expect.objectContaining({
      table: "mcp_tool_calls",
      row: expect.objectContaining({ tool: "get_session_reviews", user_id: "staff-1", ok: true }),
    }));
  });
});
