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
