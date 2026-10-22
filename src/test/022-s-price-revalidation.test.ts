import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, type FetchQueryOptions } from "@tanstack/react-query";
const h = vi.hoisted(() => ({ price: 1900, getProduct: vi.fn() }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: (options: unknown) => options,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store.functions", () => ({ getProduct: h.getProduct, listProducts: vi.fn() }));
vi.mock("@/lib/store-preview.functions", () => ({ getPreviewProduct: vi.fn(), getPreviewStorefront: vi.fn() }));
vi.mock("@/lib/store-public.functions", () => ({ getLiveStorefrontContent: vi.fn() }));
vi.mock("@/lib/store-public-client.server", () => ({ getPublicStoreClient: vi.fn() }));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  readPublicProductRows: vi.fn(), hydratePublicProductChildren: vi.fn(), PUBLIC_PRODUCTS_VIEW: "store_public_products",
}));
import { useStorefrontProduct } from "@/components/store/useStorefrontData";
import { FEED_CACHE_HEADERS, feedMeta, notModifiedResponse } from "@/lib/store-feed.server";

beforeEach(() => {
  h.price = 1900;
  h.getProduct.mockReset().mockImplementation(async () => ({
    product: { id: "p1", slug: "kit", title: "Kit", price_cents: h.price, product_images: [], product_variants: [] },
  }));
});

describe("T161 next-read catalogue price freshness", () => {
  it("the actual product hook options do not return the old price on a second query read", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const options = useStorefrontProduct("live", "kit") as unknown as FetchQueryOptions<any>;
    const first = await client.fetchQuery(options);
    expect(first.product.price_cents).toBe(1900);
    h.price = 2900;
    const second = await client.fetchQuery(options);
    expect(second.product.price_cents).toBe(2900);
    expect(h.getProduct).toHaveBeenCalledTimes(2);
    client.clear();
  });

  it("feed caches must revalidate before using a previously served price", () => {
    const policy = FEED_CACHE_HEADERS["Cache-Control"];
    expect(policy).toMatch(/max-age=0(?:,|$)/);
    expect(policy).toMatch(/must-revalidate|no-cache/);
    expect(policy).not.toContain("max-age=3600");
  });

  it("unchanged feeds can return 304, while a price edit changes the actual feed ETag", () => {
    const item: any = { id: "p1", itemGroupId: "p1", title: "Kit", description: "Kit", link: "https://ilwirsports.app/product/kit", imageLink: "https://example.test/kit.jpg", additionalImages: [], price: "19.00 MYR", availability: "in stock", condition: "new", brand: "ILWIR SPORTS" };
    const before = feedMeta([item], "google-xml");
    const request = new Request("https://ilwirsports.app/api/public/store-feed/google.xml", { headers: { "If-None-Match": before.etag } });
    expect(notModifiedResponse(request, before.etag, before.lastModified)?.status).toBe(304);
    const after = feedMeta([{ ...item, price: "29.00 MYR" }], "google-xml");
    expect(after.etag).not.toBe(before.etag);
    expect(notModifiedResponse(request, after.etag, after.lastModified)).toBeNull();
  });
});
