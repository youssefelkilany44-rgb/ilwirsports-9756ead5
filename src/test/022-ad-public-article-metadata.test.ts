import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDb = vi.hoisted(() => {
  const state: { row: Record<string, unknown> | null; calls: unknown[][] } = { row: null, calls: [] };
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "lte"]) {
    query[method] = vi.fn((...args: unknown[]) => {
      state.calls.push([method, ...args]);
      return query;
    });
  }
  query.maybeSingle = vi.fn(async () => ({ data: state.row, error: null }));
  const client = { from: vi.fn((table: string) => { state.calls.push(["from", table]); return query; }) };
  return { state, query, client };
});

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mockDb.client }));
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

import { getPublicArticle } from "@/lib/admin-articles.functions";

beforeEach(() => {
  mockDb.state.calls.length = 0;
  mockDb.state.row = {
    id: "article-id",
    slug: "product-guide",
    title: "Product guide",
    excerpt: "Verified product facts.",
    body_md: "A deterministic description.",
    hero_url: null,
    author_name: "ILWIR Editorial",
    sport_slug: null,
    country_code: null,
    city: null,
    published_at: "2026-10-20T00:00:00.000Z",
    updated_at: null,
    seo_title: null,
    meta_description: null,
    faq: [],
    featured: false,
    metadata: { auto: true, enriched: "false", internal_note: "SECRET_METADATA_SENTINEL" },
  };
});

describe("Spec 022 AD T104 public article metadata boundary", () => {
  it("derives strict noindex state and never exposes raw metadata", async () => {
    const article = await getPublicArticle({ data: { slug: "product-guide" } });

    expect(mockDb.client.from).toHaveBeenCalledWith("articles");
    expect(mockDb.query.select).toHaveBeenCalledWith(expect.stringContaining("metadata"));
    expect(article).toMatchObject({ is_unenriched_product_article: true });
    expect(article).not.toHaveProperty("metadata");
    expect(JSON.stringify(article)).not.toContain("SECRET_METADATA_SENTINEL");
  });

  it("treats only an explicit enriched=true value as enriched", async () => {
    mockDb.state.row = { ...mockDb.state.row, metadata: { auto: true, enriched: true } };
    const article = await getPublicArticle({ data: { slug: "product-guide" } });

    expect(article).toMatchObject({ is_unenriched_product_article: false });
    expect(article).not.toHaveProperty("metadata");
  });
});

describe("Spec036 R188 — auto editorial hubs must not inherit product noindex", () => {
  it("lets a genuine approved AI hub be indexable, without leaking private metadata", async () => {
    mockDb.state.row = {
      ...mockDb.state.row,
      product_id: null,
      metadata: { auto: true, article_agent: "hub", indexable: true, enriched: undefined,
        private_claim: "DO_NOT_LEAK" },
    };
    const article = await getPublicArticle({ data: { slug: "sport-hub-guide" } });
    expect(article).toMatchObject({ is_unenriched_product_article: false });
    expect(article).not.toHaveProperty("metadata");
    expect(JSON.stringify(article)).not.toContain("DO_NOT_LEAK");
  });

  it("keeps unenriched hub drafts fail-closed when the CMS indexable flag is absent or false", async () => {
    for (const indexable of [undefined, false, "true"]) {
      mockDb.state.row = {
        ...mockDb.state.row,
        product_id: null,
        metadata: { auto: true, article_agent: "hub", indexable },
      };
      const article = await getPublicArticle({ data: { slug: "unfinished-guide" } });
      expect(article?.is_unenriched_product_article).toBe(true);
    }
  });

  it("does not let product-linked or session-story content impersonate an approved hub", async () => {
    mockDb.state.row = {
      ...mockDb.state.row,
      product_id: "00000000-0000-4000-8000-000000000001",
      metadata: { auto: true, article_agent: "hub", indexable: true },
    };
    const productLinked = await getPublicArticle({ data: { slug: "linked-product" } });
    expect(productLinked?.is_unenriched_product_article).toBe(true);

    mockDb.state.row = {
      ...mockDb.state.row,
      product_id: null,
      metadata: { auto: true, article_agent: "hub", indexable: true, session_article: true },
    };
    const session = await getPublicArticle({ data: { slug: "session-story" } });
    expect(session?.is_unenriched_product_article).toBe(true);
  });
});
