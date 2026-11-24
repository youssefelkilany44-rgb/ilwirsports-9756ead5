import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  guardError: vi.fn((guard: { code: string; error: string }) => ({
    content: [{ type: "text" as const, text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  errorResult: vi.fn((message: string, code: string) => ({
    content: [{ type: "text" as const, text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  })),
  jsonResult: vi.fn((payload: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  })),
  loadFeedItems: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: mocks.requireAdmin,
  guardError: mocks.guardError,
  errorResult: mocks.errorResult,
  jsonResult: mocks.jsonResult,
  // `_staff.ts` imports this, and admin-get-channel-feed-status goes through requireStaff.
  // A `has_role` fake that grants the first role keeps the real guard logic under test.
  supabaseForUser: () => ({ rpc: async () => ({ data: true, error: null }) }),
}));

vi.mock("@/lib/store-feed.server", () => ({
  loadFeedItems: mocks.loadFeedItems,
}));

vi.mock("@/lib/store-public-client.server",()=>({getPublicStoreClient:()=>({from:mocks.from})}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from },
}));

const context = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as any;

function productQuery(result: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range:vi.fn().mockResolvedValue({...result,count:Array.isArray(result.data)?result.data.length:null}),
  };
  mocks.from.mockReturnValue(query);
  return query;
}

const feedItem = {
  id: "product:variant",
  itemGroupId: "product",
  title: "Jersey",
  price: "10.00 MYR",
  availability: "in_stock" as const,
  imageLink: "https://example.com/jersey.png",
};

describe("MCP feed read boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-user" });
    mocks.loadFeedItems.mockResolvedValue({ items: [], skipped: [], error: false });
  });

  it("admin channel status returns feed_failed when the loader reports an error", async () => {
    mocks.loadFeedItems.mockResolvedValue({
      items: [feedItem],
      skipped: [],
      error: true,
      errorMessage: "catalogue unavailable",
    });
    const tool = (await import("@/lib/mcp/tools/admin-get-channel-feed-status")).default;

    const result: any = await (tool as any).handler({}, context);

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("feed_failed");
    expect(result.structuredContent).not.toHaveProperty("counts");
  });

  it("admin channel status preserves a true empty successful feed", async () => {
    const tool = (await import("@/lib/mcp/tools/admin-get-channel-feed-status")).default;

    const result: any = await (tool as any).handler({}, context);

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.counts).toEqual({ included: 0, skipped: 0 });
  });

  it("feed preview returns feed_failed before reading products when the loader fails", async () => {
    mocks.loadFeedItems.mockResolvedValue({
      items: [feedItem],
      skipped: [],
      error: true,
      errorMessage: "catalogue unavailable",
    });
    const tool = (await import("@/lib/mcp/tools/feed-preview-diff")).default;

    const result: any = await (tool as any).handler({ only_mismatches: false }, context);

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("feed_failed");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("feed preview returns read_failed when products reports an error even with data", async () => {
    const query = productQuery({
      data: [{ id: "product", title: "Untrusted data" }],
      error: { message: "products unavailable" },
    });
    mocks.loadFeedItems.mockResolvedValue({ items: [feedItem], skipped: [], error: false });
    const tool = (await import("@/lib/mcp/tools/feed-preview-diff")).default;

    const result: any = await (tool as any).handler({ only_mismatches: false }, context);

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("read_failed");
    expect(query.in).toHaveBeenCalled();
    expect(result.structuredContent).not.toHaveProperty("rows");
  });

  it("feed preview preserves a true empty successful feed", async () => {
    productQuery({ data: [], error: null });
    const tool = (await import("@/lib/mcp/tools/feed-preview-diff")).default;

    const result: any = await (tool as any).handler({ only_mismatches: false }, context);

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ rows: [], total: 0, mismatches: 0 });
  });
});
