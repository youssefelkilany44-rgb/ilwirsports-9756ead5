/**
 * Spec 023 T25 — session story pages: indexability is a strict allow-list.
 *
 * A session article is indexable ONLY when metadata.indexable === true.
 * Missing / false → noindex,follow on /blog/<slug>, and the row must not appear
 * in the blog index (journal), the sitemap, or the sitemap index count.
 * Non-session articles are unaffected.
 *
 * The Supabase mock below is an in-memory builder that evaluates the real
 * PostgREST filter strings the production code sends (`.eq`, `.or`), so the
 * listing assertions check actual filter behaviour, not just call shapes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  excludesNonIndexableSessionArticles,
  isNoindexSessionArticle,
  isSessionArticle,
  isSessionArticleIndexable,
} from "@/lib/session-article/visibility";
import { getPublicArticle } from "@/lib/admin-articles.functions";
import { getJournalOverview } from "@/lib/journal.functions";
import { Route as BlogSlugRoute } from "@/routes/blog.$slug";
import { Route as SitemapArticlesRoute } from "@/routes/sitemap-articles[.]xml";
import { Route as SitemapIndexRoute } from "@/routes/sitemap[.]xml";

type Row = Record<string, any>;

const db = vi.hoisted(() => {
  const state = {
    articles: [] as Row[],
    calls: [] as Array<[string, ...unknown[]]>,
  };

  const jsonText = (row: Row, key: string): string | null => {
    const v = row.metadata?.[key];
    return v === undefined || v === null ? null : String(v);
  };

  const readCol = (row: Row, col: string): string | null => {
    const m = /^metadata->>(\w+)$/.exec(col);
    if (m) return jsonText(row, m[1]);
    const v = row[col];
    return v === undefined || v === null ? null : String(v);
  };

  // Supports the only forms production code uses: metadata->>key.is.null and metadata->>key.eq.value
  const evalOrClause = (row: Row, clause: string): boolean => {
    const m = /^metadata->>(\w+)\.(is|eq)\.(.+)$/.exec(clause);
    if (!m) throw new Error(`unsupported or() clause in test double: ${clause}`);
    const [, key, op, val] = m;
    const v = jsonText(row, key);
    if (op === "is") {
      if (val !== "null") throw new Error(`unsupported is-operand: ${val}`);
      return v === null;
    }
    return v === val;
  };

  function from(table: string) {
    let rows: Row[] = table === "articles" ? state.articles.slice() : [];
    let limit: number | null = null;
    let wantCount = false;
    let headOnly = false;

    const builder: any = {
      select(cols: string, opts?: { count?: string; head?: boolean }) {
        state.calls.push(["select", table, cols]);
        wantCount = Boolean(opts?.count);
        headOnly = Boolean(opts?.head);
        return builder;
      },
      eq(col: string, val: unknown) {
        state.calls.push(["eq", col, val]);
        rows = rows.filter((r) => readCol(r, col) === String(val));
        return builder;
      },
      in(col: string, vals: unknown[]) {
        state.calls.push(["in", col, vals]);
        rows = rows.filter((r) => vals.map(String).includes(readCol(r, col) ?? ""));
        return builder;
      },
      lte(col: string, val: string) {
        state.calls.push(["lte", col, val]);
        rows = rows.filter((r) => (readCol(r, col) ?? "") <= val);
        return builder;
      },
      or(expr: string) {
        state.calls.push(["or", expr]);
        const clauses = expr.split(",").map((c) => c.trim());
        rows = rows.filter((r) => clauses.some((c) => evalOrClause(r, c)));
        return builder;
      },
      order() {
        return builder;
      },
      limit(n: number) {
        limit = n;
        return builder;
      },
      maybeSingle() {
        const first = rows[0] ?? null;
        return Promise.resolve({ data: first, error: null });
      },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
        if (wantCount && headOnly) {
          return Promise.resolve({ data: null, count: rows.length, error: null }).then(
            resolve,
            reject,
          );
        }
        const data = limit === null ? rows : rows.slice(0, limit);
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return builder;
  }

  const client = { from: vi.fn(from) };
  return { state, client };
});

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.client }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: () => null,
  notFound: () => new Error("notFound"),
}));

const SESSION_PENDING = { session_article: true, ai_status: "pending", facts_hash: "h1" };
const SESSION_INDEXABLE = {
  session_article: true,
  ai_status: "ok",
  indexable: true,
  index_reason: "real_content",
};
const SESSION_THIN = {
  session_article: true,
  ai_status: "ok",
  indexable: false,
  index_reason: "thin",
};

function article(slug: string, metadata: Row | null, extra: Row = {}): Row {
  return {
    id: `id-${slug}`,
    slug,
    title: `Title ${slug}`,
    excerpt: "Excerpt",
    meta_description: null,
    hero_url: null,
    sport_slug: "futsal",
    city: "Kuala Lumpur",
    country_code: "MY",
    author_name: "ILWIR Editorial",
    status: "published",
    published_at: "2026-10-20T00:00:00.000Z",
    updated_at: "2026-10-20T00:00:00.000Z",
    body_md: "Body",
    faq: [],
    featured: false,
    metadata,
    ...extra,
  };
}

const FIXTURE = [
  article("normal-guide", {}),
  article("legacy-null-meta", null),
  article("session-indexable", SESSION_INDEXABLE),
  article("session-pending", SESSION_PENDING),
  article("session-thin", SESSION_THIN),
  article("flagged-false", { session_article: false }),
];

const EXPECTED_LISTED = ["normal-guide", "legacy-null-meta", "session-indexable", "flagged-false"];
const EXPECTED_HIDDEN = ["session-pending", "session-thin"];

beforeEach(() => {
  db.state.calls.length = 0;
  db.state.articles = FIXTURE.map((r) => ({
    ...r,
    metadata: r.metadata ? { ...r.metadata } : r.metadata,
  }));
  db.client.from.mockClear();
});

describe("023 T25 pure visibility helpers", () => {
  it("recognises only boolean session_article === true as a session article", () => {
    expect(isSessionArticle({ session_article: true })).toBe(true);
    expect(isSessionArticle({ session_article: false })).toBe(false);
    expect(isSessionArticle({})).toBe(false);
    expect(isSessionArticle(null)).toBe(false);
    expect(isSessionArticle(undefined)).toBe(false);
    expect(isSessionArticle("session_article")).toBe(false);
    expect(isSessionArticle([{ session_article: true }])).toBe(false);
  });

  it("is indexable only for a session article with indexable === true", () => {
    expect(isSessionArticleIndexable({ session_article: true, indexable: true })).toBe(true);
    expect(isSessionArticleIndexable({ session_article: true, indexable: false })).toBe(false);
    expect(isSessionArticleIndexable({ session_article: true })).toBe(false);
    expect(isSessionArticleIndexable({ session_article: true, indexable: "true" })).toBe(false);
    expect(isSessionArticleIndexable({ indexable: true })).toBe(false);
    expect(isSessionArticleIndexable(null)).toBe(false);
  });

  it("flags noindex for a session article that is not indexable, never for other articles", () => {
    expect(isNoindexSessionArticle(SESSION_PENDING)).toBe(true);
    expect(isNoindexSessionArticle(SESSION_THIN)).toBe(true);
    expect(isNoindexSessionArticle(SESSION_INDEXABLE)).toBe(false);
    expect(isNoindexSessionArticle({})).toBe(false);
    expect(isNoindexSessionArticle({ session_article: false, indexable: false })).toBe(false);
    expect(isNoindexSessionArticle(null)).toBe(false);
  });

  it("exports the exact PostgREST filter: non-session (null or false) OR indexable", () => {
    expect(excludesNonIndexableSessionArticles).toBe(
      "metadata->>session_article.is.null,metadata->>session_article.eq.false,metadata->>indexable.eq.true",
    );
  });
});

describe("023 T25 article page robots (blog.$slug head)", () => {
  const base = {
    id: "id-x",
    slug: "x",
    title: "Session story",
    excerpt: "Excerpt",
    body_md: "Body",
    hero_url: null,
    author_name: "ILWIR Editorial",
    author_byline: "Founder",
    author_title: "Founder, ILWIR Sports",
    sport_slug: null,
    country_code: null,
    city: null,
    published_at: "2026-10-20T00:00:00.000Z",
    updated_at: null,
    faq: [],
    related: [],
    rails: null,
    is_unenriched_product_article: false,
    is_session_article_noindex: false,
  };

  function robotsFor(loaderData: Record<string, unknown>) {
    const head = (BlogSlugRoute as any).options.head;
    const result = head({ params: { slug: "x" }, loaderData, match: {} });
    return (result.meta ?? []).filter((m: { name?: string }) => m.name === "robots");
  }

  it("session article that is not indexable (pending or thin) is noindex,follow", () => {
    expect(robotsFor({ ...base, is_session_article_noindex: true })).toEqual([
      { name: "robots", content: "noindex,follow" },
    ]);
  });

  it("indexable session article and normal article carry no noindex", () => {
    expect(robotsFor({ ...base, is_session_article_noindex: false })).toEqual([]);
  });

  it("unenriched product article keeps its existing noindex rule", () => {
    expect(robotsFor({ ...base, is_unenriched_product_article: true })).toEqual([
      { name: "robots", content: "noindex,follow" },
    ]);
  });

  it("getPublicArticle derives the session noindex flag and never exposes raw metadata", async () => {
    const cases: Array<[string, boolean]> = [
      ["session-pending", true],
      ["session-thin", true],
      ["session-indexable", false],
      ["normal-guide", false],
      ["flagged-false", false],
    ];
    for (const [slug, expected] of cases) {
      const out: any = await (getPublicArticle as any)({ data: { slug } });
      expect(out.is_session_article_noindex, slug).toBe(expected);
      expect(out).not.toHaveProperty("metadata");
    }
  });
});

describe("023 T25 public listings exclude non-indexable session articles", () => {
  it("sitemap-articles.xml lists indexable and non-session articles only", async () => {
    const handler = (SitemapArticlesRoute as any).options.server.handlers.GET;
    const res: any = await handler({
      request: new Request("https://ilwirsports.app/sitemap-articles.xml"),
    });
    const xml: string = typeof res === "string" ? res : await res.text();

    for (const slug of EXPECTED_LISTED) expect(xml, slug).toContain(`/blog/${slug}</loc>`);
    for (const slug of EXPECTED_HIDDEN) expect(xml, slug).not.toContain(`/blog/${slug}</loc>`);
    expect(db.state.calls).toContainEqual(["or", excludesNonIndexableSessionArticles]);
  });

  it("sitemap index does not advertise the articles child when only non-indexable session articles exist", async () => {
    db.state.articles = [
      article("session-pending", SESSION_PENDING),
      article("session-thin", SESSION_THIN),
    ];
    const handler = (SitemapIndexRoute as any).options.server.handlers.GET;
    const res: any = await handler({ request: new Request("https://ilwirsports.app/sitemap.xml") });
    const xml: string = typeof res === "string" ? res : await res.text();
    expect(xml).not.toContain("/sitemap-articles.xml");
  });

  it("sitemap index advertises the articles child when an indexable session article exists", async () => {
    db.state.articles = [article("session-indexable", SESSION_INDEXABLE)];
    const handler = (SitemapIndexRoute as any).options.server.handlers.GET;
    const res: any = await handler({ request: new Request("https://ilwirsports.app/sitemap.xml") });
    const xml: string = typeof res === "string" ? res : await res.text();
    expect(xml).toContain("/sitemap-articles.xml");
  });

  it("blog index journal overview lists indexable and non-session articles and hides the rest", async () => {
    const overview: any = await (getJournalOverview as any)();
    const slugs = overview.articles.map((a: { slug: string }) => a.slug).sort();
    expect(slugs).toEqual([...EXPECTED_LISTED].sort());
  });
});
