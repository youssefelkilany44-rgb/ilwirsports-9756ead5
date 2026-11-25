import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ related: vi.fn(), hydrate: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      inputValidator: () => chain,
      middleware: () => chain,
      handler: (handler: unknown) => ({ __handler: handler }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/store/related-products.server", () => ({ readRelatedProducts: h.related }));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({
    from: (table: string) => {
      if (table !== "reviews") throw new Error("Unexpected table");
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => Promise.resolve({ data: [] }),
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  PUBLIC_PRODUCTS_VIEW: "store_public_products",
  readPublicProductRows: async () => [
    {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "match-shirt",
      title: "Match shirt",
      club_id: null,
      collection_id: null,
      product_kind: "physical",
      price_cents: 9900,
    },
  ],
  hydratePublicProductChildren: h.hydrate,
}));
vi.mock("@/lib/store-badges.server", () => ({
  computeBestSellerIds: async () => new Set(),
  sumStock: () => 7,
}));
vi.mock("@/lib/store-badges", () => ({ deriveBadges: () => [] }));
import { getProduct } from "@/lib/store.functions";
const handler = (
  getProduct as unknown as {
    __handler: (input: {
      data: { slug: string };
    }) => Promise<{ product: Record<string, unknown>; reviews: unknown[]; related: unknown[] }>;
  }
).__handler;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.hydrate.mockImplementation(async (_client: unknown, rows: Record<string, unknown>[]) =>
    rows.map((row) => ({
      ...row,
      product_variants: [
        { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", stock: 7, price_cents: 9900 },
      ],
    })),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
describe("optional related products cannot stall the PDP", () => {
  it("returns the native product within750ms when recommendations never resolve", async () => {
    h.related.mockImplementation(() => new Promise<never>(() => {}));
    let result: Awaited<ReturnType<typeof handler>> | undefined;
    void handler({ data: { slug: "match-shirt" } }).then((value) => {
      result = value;
    });
    await vi.dynamicImportSettled();
    expect(h.related).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "11111111-1111-4111-8111-111111111111" }),
    );
    await vi.advanceTimersByTimeAsync(749);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toMatchObject({
      product: {
        slug: "match-shirt",
        price_cents: 9900,
        total_stock: 7,
        product_variants: [{ stock: 7, price_cents: 9900 }],
      },
      related: [],
      reviews: [],
    });
    expect(vi.getTimerCount()).toBe(0);
  });
  it("starts the deadline before native child hydration and keeps timely recommendations", async () => {
    h.related.mockResolvedValue([
      { id: "22222222-2222-4222-8222-222222222222", slug: "match-shorts" },
    ]);
    let release!: () => void;
    h.hydrate.mockImplementation(
      (_client: unknown, rows: Record<string, unknown>[]) =>
        new Promise((resolve) => {
          release = () => resolve(rows.map((row) => ({ ...row, product_variants: [] })));
        }),
    );
    const result = handler({ data: { slug: "match-shirt" } });
    await vi.dynamicImportSettled();
    expect(h.related).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    release();
    await expect(result).resolves.toMatchObject({
      product: { slug: "match-shirt" },
      related: [{ slug: "match-shorts" }],
    });
  });
});
