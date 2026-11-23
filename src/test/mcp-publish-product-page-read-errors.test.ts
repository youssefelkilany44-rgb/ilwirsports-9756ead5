import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  db: null as ReturnType<typeof createMockDb> | null,
}));

vi.mock("@/lib/mcp/tools/_admin", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>("@/lib/mcp/tools/_admin");
  return {
    ...actual,
    requireAdmin: vi.fn(async () => ({ ok: true as const, userId: "admin-user" })),
    supabaseServiceRole: vi.fn(() => ({ from: (table: string) => state.db?.from(table) })),
  };
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => state.db?.from(table),
  },
}));

type ReadResult = { data: unknown; error: unknown };

function createQuery(table: string, read: ReadResult, calls: string[]) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => read),
    update: vi.fn(() => query),
    delete: vi.fn(() => query),
    insert: vi.fn(() => query),
    single: vi.fn(async () => ({ data: null, error: null })),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve({ error: null }).then(resolve, reject),
  };
  calls.push(`from:${table}`);
  return query;
}

function createMockDb(plans: Record<string, ReadResult[]>) {
  const calls: string[] = [];
  const from = vi.fn((table: string) =>
    createQuery(table, plans[table]?.shift() ?? { data: null, error: null }, calls),
  );
  return { from, calls };
}

const productId = "00000000-0000-0000-0000-000000000001";
const input = { product_id: productId };
const context = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as any;

function resultCode(result: unknown) {
  return (result as any).structuredContent?.error?.code;
}

import publishProductPageTool from "@/lib/mcp/tools/publish-product-page";

describe("publish_product_page read-error boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns read_failed when the product lookup errors before checking data", async () => {
    state.db = createMockDb({
      products: [{ data: null, error: { message: "products unavailable" } }],
    });

    const result: any = await (publishProductPageTool as any).handler(input, context);

    expect(result.isError).toBe(true);
    expect(resultCode(result)).toBe("read_failed");
    // T163 (3a5c4935d): driver/read text is not echoed to the caller; the code carries the failure.
    expect(result.structuredContent.error.message).not.toContain("products unavailable");
    expect(state.db.calls).toEqual(["from:products"]);
  });

  it("keeps a successful missing product on the not_found path", async () => {
    state.db = createMockDb({
      products: [{ data: null, error: null }],
    });

    const result: any = await (publishProductPageTool as any).handler(input, context);

    expect(result.isError).toBe(true);
    expect(resultCode(result)).toBe("not_found");
    expect(state.db.calls).toEqual(["from:products"]);
  });

  it("returns read_failed when the SEO draft lookup errors before checking data", async () => {
    state.db = createMockDb({
      products: [{ data: { id: productId }, error: null }],
      product_seo_drafts: [{ data: null, error: { message: "drafts unavailable" } }],
    });

    const result: any = await (publishProductPageTool as any).handler(input, context);

    expect(result.isError).toBe(true);
    expect(resultCode(result)).toBe("read_failed");
    expect(result.structuredContent.error.message).not.toContain("drafts unavailable");
    expect(state.db.calls).toEqual(["from:products", "from:product_seo_drafts"]);
  });

  it("keeps a successful missing SEO draft on the no_draft path", async () => {
    state.db = createMockDb({
      products: [{ data: { id: productId }, error: null }],
      product_seo_drafts: [{ data: null, error: null }],
    });

    const result: any = await (publishProductPageTool as any).handler(input, context);

    expect(result.isError).toBe(true);
    expect(resultCode(result)).toBe("no_draft");
    expect(state.db.calls).toEqual(["from:products", "from:product_seo_drafts"]);
  });
});
