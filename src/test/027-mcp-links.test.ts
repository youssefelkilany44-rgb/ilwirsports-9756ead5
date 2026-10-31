/* eslint-disable @typescript-eslint/no-explicit-any -- the fake Supabase client and tool results are untyped by design */
/**
 * 027 T034 (US5): review and story links agree across the MCP surfaces.
 *
 * The rule under test: a review link prefers the session's readable slug and falls back to the
 * UUID; a story URL is published only for a published article with a slug, so a private draft or
 * an absent article never gains a public URL. The readiness flag ("could a new story be created")
 * and the actual article status are separate fields and must not be conflated.
 *
 * The database is a small fake. Local evidence only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { APP_ORIGIN } from "@/lib/routes";
import { buildSessionReviewMcpLinks } from "@/lib/mcp/session-review-links";
import {
  summarizeSessionArticleRow,
  type SessionArticleRow,
} from "@/lib/session-article/lookup.server";
import getSessionArticle from "@/lib/mcp/tools/get-session-article";
import getSessionReviewLink from "@/lib/mcp/tools/get-session-review-link";

const HOST = "00000000-0000-4000-8000-000000000001";
const STRANGER = "00000000-0000-4000-8000-000000000003";
const SESSION = "11111111-1111-4111-8111-111111111111";
const SLUG = "futsal-night-kuala-lumpur";

const H = vi.hoisted(() => ({
  state: {
    session: null as Record<string, unknown> | null,
    article: null as Record<string, unknown> | null,
    participant: null as Record<string, unknown> | null,
    reviewCount: 0,
    staffRoles: [] as string[],
  },
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: () => fakeClient() }));

function matches(row: Record<string, unknown>, filters: Array<[string, unknown]>) {
  return filters.every(([col, value]) =>
    Array.isArray(value) ? value.includes(row[col]) : row[col] === value,
  );
}

function fakeClient() {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      let head = false;
      const rows = () => {
        if (table === "sessions") return H.state.session ? [H.state.session] : [];
        if (table === "articles") return H.state.article ? [H.state.article] : [];
        if (table === "session_participants")
          return H.state.participant ? [H.state.participant] : [];
        if (table === "session_reviews") return [];
        return [];
      };
      const q: Record<string, unknown> = {
        select: (_cols?: string, opts?: { head?: boolean }) => {
          head = opts?.head === true;
          return q;
        },
        eq: (col: string, value: unknown) => {
          filters.push([col, value]);
          return q;
        },
        in: (col: string, values: unknown[]) => {
          filters.push([col, values]);
          return q;
        },
        maybeSingle: async () => ({
          data: rows().filter((r) => matches(r, filters))[0] ?? null,
          error: null,
        }),
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(
            head
              ? { data: null, count: H.state.reviewCount, error: null }
              : { data: rows().filter((r) => matches(r, filters)), error: null },
          ).then(resolve, reject),
      };
      return q;
    },
    rpc: async (name: string, args: Record<string, unknown>) => ({
      data: name === "has_role" ? H.state.staffRoles.includes(String(args._role)) : null,
      error: null,
    }),
  };
}

function ctxFor(userId: string | null): ToolContext {
  return {
    isAuthenticated: () => userId !== null,
    getUserId: () => userId,
    getToken: () => userId ?? "",
  } as unknown as ToolContext;
}

/** Both tools return their payload as the whole structured content (no single wrapper key). */
function body(result: any): any {
  const sc = result.structuredContent;
  if (result.isError) return { error: true, code: sc?.error?.code };
  return sc;
}

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION,
    title: "Futsal Night",
    slug: SLUG,
    host_id: HOST,
    // Inside the 14-day window, so the review link is open.
    end_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    status: "completed",
    ...overrides,
  };
}

function article(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "article-1",
    session_id: SESSION,
    slug: SLUG,
    title: "Futsal Night, in three moments",
    excerpt: "A close one.",
    status: "published",
    metadata: { indexable: true },
    ...overrides,
  };
}

beforeEach(() => {
  process.env.SUPABASE_URL = "https://example.supabase.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable-key";
  H.state.session = session();
  H.state.article = null;
  H.state.participant = null;
  H.state.reviewCount = 0;
  H.state.staffRoles = [];
});

describe("buildSessionReviewMcpLinks: readable slug first, UUID fallback", () => {
  it("uses the session slug in the review path", () => {
    const links = buildSessionReviewMcpLinks({
      sessionId: SESSION,
      slug: SLUG,
      verifiedReviewCount: 0,
    });
    expect(links.review_url).toBe(`${APP_ORIGIN}/session/${SLUG}/review`);
    expect(links.recap_url).toBe(`${APP_ORIGIN}/sessions/${SESSION}/recap`);
  });

  it("falls back to the UUID when the slug is missing, blank or not a string", () => {
    for (const slug of [null, undefined, "", "   ", 42]) {
      const links = buildSessionReviewMcpLinks({
        sessionId: SESSION,
        slug: slug as never,
        verifiedReviewCount: 0,
      });
      expect(links.review_url).toBe(`${APP_ORIGIN}/sessions/${SESSION}/review`);
    }
  });

  it("encodes a slug that needs it instead of emitting a broken path", () => {
    const links = buildSessionReviewMcpLinks({
      sessionId: SESSION,
      slug: "futsal night / court 2",
      verifiedReviewCount: 0,
    });
    expect(links.review_url).toBe(`${APP_ORIGIN}/session/futsal%20night%20%2F%20court%202/review`);
  });

  it("reports story readiness from the verified review count", () => {
    expect(
      buildSessionReviewMcpLinks({ sessionId: SESSION, slug: SLUG, verifiedReviewCount: 3 }),
    ).toMatchObject({ article_status: "ready_to_create", article_status_reason: null });
    expect(
      buildSessionReviewMcpLinks({ sessionId: SESSION, slug: SLUG, verifiedReviewCount: 1 }),
    ).toMatchObject({ article_status: "not_yet" });
  });
});

describe("summarizeSessionArticleRow: a public URL only for a published, slugged article", () => {
  const cases: Array<[string, SessionArticleRow | null, string, boolean]> = [
    ["an indexed published article", article() as SessionArticleRow, "live_indexed", true],
    [
      "a published but noindex article",
      article({
        metadata: { indexable: false, index_reason: "too_few_reviews" },
      }) as SessionArticleRow,
      "live_noindex",
      true,
    ],
    [
      "a published article whose indexing is pending",
      article({ metadata: { ai_status: "pending" } }) as SessionArticleRow,
      "pending",
      true,
    ],
    ["a private draft", article({ status: "draft" }) as SessionArticleRow, "private_draft", false],
    ["an absent article", null, "none", false],
    [
      "a published article with no slug",
      article({ slug: "  " }) as SessionArticleRow,
      "live_indexed",
      false,
    ],
    [
      "a row in an unknown status",
      article({ status: "scheduled" }) as SessionArticleRow,
      "none",
      false,
    ],
  ];

  for (const [label, row, status, hasUrl] of cases) {
    it(`${label} -> ${status}${hasUrl ? " with a URL" : " without a URL"}`, () => {
      const summary = summarizeSessionArticleRow(row);
      expect(summary.article_status).toBe(status);
      expect(summary.article_url === null).toBe(!hasUrl);
      if (hasUrl) expect(summary.article_url).toBe(`${APP_ORIGIN}/blog/${SLUG}`);
    });
  }

  it("keeps the noindex reason so the caller can explain it", () => {
    const summary = summarizeSessionArticleRow(
      article({ metadata: { indexable: false, index_reason: "too_few_reviews" } }),
    );
    expect(summary.index_reason).toBe("too_few_reviews");
  });
});

describe("get_session_article: private drafts never gain a public URL", () => {
  it("returns a private draft to the host with no article_url", async () => {
    H.state.article = article({ status: "draft" });
    const data = body(
      await (getSessionArticle as any).handler({ session_id: SESSION }, ctxFor(HOST)),
    );
    expect(data).toMatchObject({
      article_status: "private_draft",
      article_url: null,
      title: "Futsal Night, in three moments",
    });
  });

  it("returns the public URL for a published article", async () => {
    H.state.article = article();
    const data = body(
      await (getSessionArticle as any).handler({ session_id: SESSION }, ctxFor(HOST)),
    );
    expect(data).toMatchObject({
      article_status: "live_indexed",
      article_url: `${APP_ORIGIN}/blog/${SLUG}`,
    });
  });

  it("returns none and a null URL when the session has no article", async () => {
    const data = body(
      await (getSessionArticle as any).handler({ session_id: SESSION }, ctxFor(HOST)),
    );
    expect(data).toMatchObject({ article_status: "none", article_url: null, title: null });
  });

  it("refuses a signed-in stranger", async () => {
    H.state.article = article();
    const result = await (getSessionArticle as any).handler(
      { session_id: SESSION },
      ctxFor(STRANGER),
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("forbidden");
  });
});

describe("get_session_review_link: the review link and the story status agree", () => {
  it("returns the slug review link, the recap link and a null story URL for a private draft", async () => {
    H.state.article = article({ status: "draft" });
    const data = body(
      await (getSessionReviewLink as any).handler({ session_id: SESSION }, ctxFor(HOST)),
    );
    expect(data.review_url).toBe(`${APP_ORIGIN}/session/${SLUG}/review`);
    expect(data.recap_url).toBe(`${APP_ORIGIN}/sessions/${SESSION}/recap`);
    expect(data.article_url).toBeNull();
    expect(data.session_article_status).toBe("private_draft");
    // Readiness and the actual article are separate fields, never one overloaded value.
    expect(data.article_status).toBe("not_yet");
  });

  it("falls back to the UUID review path when the session has no slug", async () => {
    H.state.session = session({ slug: null });
    const data = body(
      await (getSessionReviewLink as any).handler({ session_id: SESSION }, ctxFor(HOST)),
    );
    expect(data.review_url).toBe(`${APP_ORIGIN}/sessions/${SESSION}/review`);
    expect(data.slug).toBeNull();
  });

  it("reports the published story URL and readiness together", async () => {
    H.state.article = article();
    H.state.reviewCount = 3;
    const data = body(
      await (getSessionReviewLink as any).handler({ session_id: SESSION }, ctxFor(HOST)),
    );
    expect(data).toMatchObject({
      article_status: "ready_to_create",
      session_article_status: "live_indexed",
      article_url: `${APP_ORIGIN}/blog/${SLUG}`,
    });
  });

  it("hides the review link outside the window but still reports the recap and story", async () => {
    H.state.session = session({ end_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
    H.state.article = article();
    const data = body(
      await (getSessionReviewLink as any).handler({ session_id: SESSION }, ctxFor(HOST)),
    );
    expect(data.review_url).toBeNull();
    expect(data.recap_url).toBe(`${APP_ORIGIN}/sessions/${SESSION}/recap`);
    expect(data.article_url).toBe(`${APP_ORIGIN}/blog/${SLUG}`);
  });
});
