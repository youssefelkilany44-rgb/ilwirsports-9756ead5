import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  db: null as ReturnType<typeof createMockDb> | null,
  extract: vi.fn(),
  brandImage: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>("@/lib/mcp/tools/_admin");
  return {
    ...actual,
    requireAdmin: vi.fn(async () => ({ ok: true as const, userId: "admin-user" })),
    supabaseServiceRole: vi.fn(() => state.db),
  };
});

vi.mock("@/lib/product-import.functions", () => ({
  extractProductImportPreview: state.extract,
}));

vi.mock("@/lib/brand-image.functions", () => ({
  brandImageAssetForStore: state.brandImage,
}));

import importProductUrlAsDraftTool from "@/lib/mcp/tools/import-product-url-as-draft";

type QueryPlan = {
  read?: { data: unknown; error: unknown };
  await?: { data?: unknown; count?: number | null; error: unknown };
  insert?: { data?: unknown; error: unknown };
};

function createQuery(
  plan: QueryPlan,
  table: string,
  insertCalls: Array<{ table: string; row: unknown }>,
) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    contains: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => plan.read ?? { data: null, error: null }),
    insert: vi.fn((row: unknown) => {
      insertCalls.push({ table, row });
      const mutation: any = {
        select: vi.fn(() => mutation),
        single: vi.fn(async () => plan.insert ?? { data: null, error: null }),
        eq: vi.fn(() => mutation),
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(plan.insert ?? { error: null }).then(resolve, reject),
      };
      return mutation;
    }),
    update: vi.fn(() => query),
    delete: vi.fn(() => query),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(plan.await ?? { error: null }).then(resolve, reject),
  };
  return query;
}

function createMockDb(plans: Record<string, QueryPlan[]>) {
  const insertCalls: Array<{ table: string; row: unknown }> = [];
  const from = vi.fn((table: string) =>
    createQuery(plans[table]?.shift() ?? {}, table, insertCalls),
  );
  return { from, insertCalls };
}

const sourceUrl = "https://supplier.example/match-jersey";
const confirmedInput = {
  source_url: sourceUrl,
  image_rights: "unknown" as const,
  attach_source_images: false,
  apply_ilwir_frame: true,
  confirm: true,
  trace_id: null,
};
const extracted = {
  title: "Match Jersey",
  description: "A jersey for match day.",
  images: [],
  price_cents: 4000,
  currency: "MYR",
  provider: "direct_html",
  brand: null,
  product_type: null,
  gtin: null,
  mpn: null,
  attempts: 1,
  degraded: false,
  message: null,
  recovery: [],
};

const context = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as any;

function resultCode(result: unknown) {
  return (result as any).structuredContent?.error?.code;
}

describe("import_product_url_as_draft read-error boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.extract.mockResolvedValue(extracted);
    state.brandImage.mockResolvedValue({
      plainPath: "plain.jpg",
      brandedPath: "branded.jpg",
      plainUrl: "https://cdn.example/plain.jpg",
      brandedUrl: "https://cdn.example/branded.jpg",
      thumbPath: "thumb.webp",
      thumbUrl: "https://cdn.example/thumb.webp",
    });
  });

  it("fails the existing-row read before extraction or any insert", async () => {
    state.db = createMockDb({
      products: [{ read: { data: null, error: { message: "products unavailable" } } }],
    });

    const result = await importProductUrlAsDraftTool.handler(confirmedInput, context);

    expect(resultCode(result)).toBe("read_failed");
    expect(state.extract).not.toHaveBeenCalled();
    expect(state.brandImage).not.toHaveBeenCalled();
    expect(state.db.insertCalls).toEqual([]);
  });

  it("keeps the successful empty existing-row read on the import path", async () => {
    state.db = createMockDb({
      products: [
        { read: { data: null, error: null } },
        { await: { count: 0, error: null } },
        {
          insert: {
            data: {
              id: "product-1",
              slug: "match-jersey",
              title: "Match Jersey",
              status: "draft",
              is_active: false,
            },
            error: null,
          },
        },
      ],
      store_audit_log: [{ await: { error: null } }],
    });

    const result = await importProductUrlAsDraftTool.handler(confirmedInput, context);

    expect(resultCode(result)).toBeUndefined();
    expect(state.extract).toHaveBeenCalledWith(sourceUrl);
    expect(state.db.insertCalls.map(({ table }) => table)).toEqual(["products", "store_audit_log"]);
  });

  it("fails a slug-count read instead of treating its count as zero", async () => {
    state.db = createMockDb({
      products: [
        { read: { data: null, error: null } },
        { await: { count: null, error: { message: "slug count unavailable" } } },
      ],
    });

    const result = await importProductUrlAsDraftTool.handler(confirmedInput, context);

    expect(resultCode(result)).toBe("read_failed");
    expect(state.extract).toHaveBeenCalledWith(sourceUrl);
    expect(state.brandImage).not.toHaveBeenCalled();
    expect(state.db.insertCalls).toEqual([]);
  });
});
