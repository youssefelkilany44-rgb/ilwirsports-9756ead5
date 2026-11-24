import { describe, expect, it, beforeEach, vi } from "vitest";
import {
  loadFeedItems,
  toGoogleXml,
  toMetaCsv,
  toTikTokCsv,
  feedMeta,
  notModifiedResponse,
  type FeedItem,
} from "@/lib/store-feed.server";
import { Route as GoogleRoute } from "@/routes/api.public.store-feed.google[.]xml";
import { Route as MetaRoute } from "@/routes/api.public.store-feed.meta[.]csv";
import { Route as TikTokRoute } from "@/routes/api.public.store-feed.tiktok[.]csv";

const mockSupabase = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({ from: mockSupabase.from }),
}));

vi.mock("@/lib/store-public-catalogue.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/store-public-catalogue.server")>();
  return {
    ...actual,
    // The feed tests already provide the hydrated child shape. Keep these
    // tests focused on feed mapping while the public-boundary tests cover the
    // real child-view hydration contract.
    hydratePublicProductChildren: vi.fn(async (_client: unknown, products: unknown[]) => products),
  };
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: mockSupabase.from,
  },
}));

function createQueryMock(result: { data: any[] | null; error: Error | null }) {
  const queryBuilder: any = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockImplementation(async (from:number,to:number)=>({...result,data:result.data?.slice(from,to+1)??null,count:result.data?.length??null})),
  };
  return queryBuilder;
}

describe("Merchant feed hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("(a) DB error -> loader signals error -> routes return 503 + no-store (not 200, not cached)", async () => {
    mockSupabase.from.mockReturnValue(
      createQueryMock({
        data: null,
        error: new Error("connection failed to replica"),
      }),
    );

    const loaderRes = await loadFeedItems();
    expect(loaderRes.error).toBe(true);
    expect(loaderRes.items).toEqual([]);

    const req = new Request("https://ilwirsports.app/api/public/store-feed/google.xml");

    // Google XML route
    const googleRes = await (GoogleRoute.options.server!.handlers as any).GET({ request: req });
    expect(googleRes.status).toBe(503);
    expect(googleRes.headers.get("cache-control")).toBe("no-store");
    const googleBody = await googleRes.text();
    expect(googleBody).toBe("Service Unavailable");

    // Meta CSV route
    const metaRes = await (MetaRoute.options.server!.handlers as any).GET({ request: req });
    expect(metaRes.status).toBe(503);
    expect(metaRes.headers.get("cache-control")).toBe("no-store");

    // TikTok CSV route
    const tiktokRes = await (TikTokRoute.options.server!.handlers as any).GET({ request: req });
    expect(tiktokRes.status).toBe(503);
    expect(tiktokRes.headers.get("cache-control")).toBe("no-store");

    // HEAD handlers
    const googleHead = await (GoogleRoute.options.server!.handlers as any).HEAD({ request: req });
    expect(googleHead.status).toBe(503);
    expect(googleHead.headers.get("cache-control")).toBe("no-store");
  });

  it("(b) empty catalog (no rows, no error) -> 200 with a valid (empty) feed", async () => {
    mockSupabase.from.mockReturnValue(
      createQueryMock({
        data: [],
        error: null,
      }),
    );

    const loaderRes = await loadFeedItems();
    expect(loaderRes.error).toBe(false);
    expect(loaderRes.items).toEqual([]);

    const req = new Request("https://ilwirsports.app/api/public/store-feed/google.xml");
    const googleRes = await (GoogleRoute.options.server!.handlers as any).GET({ request: req });
    expect(googleRes.status).toBe(200);
    expect(googleRes.headers.get("cache-control")).toContain("public");
    const xml = await googleRes.text();
    expect(xml).toContain("<channel>");
    expect(xml).toContain("</channel></rss>");
    expect(xml).not.toContain("<item>");

    const metaRes = await (MetaRoute.options.server!.handlers as any).GET({ request: req });
    expect(metaRes.status).toBe(200);
    const metaCsv = await metaRes.text();
    expect(metaCsv.split("\n")).toHaveLength(1); // Header row only

    const tiktokRes = await (TikTokRoute.options.server!.handlers as any).GET({ request: req });
    expect(tiktokRes.status).toBe(200);
    const tiktokCsv = await tiktokRes.text();
    expect(tiktokCsv.split("\n")).toHaveLength(1); // Header row only
  });

  it("(c) availability mapping: sellable>0 -> in_stock, sellable 0 -> out_of_stock", async () => {
    const products = [
      {
        id: "prod-1",
        slug: "jersey-match",
        title: "Match Jersey",
        description: "Official match jersey",
        price_cents: 15000,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: false,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: {},
        product_images: [{ url: "https://example.com/img1.jpg", position: 0 }],
        product_variants: [
          {
            id: "var-in-stock",
            sku: "SKU-S",
            gtin: null,
            mpn: null,
            size: "S",
            color: "Gold",
            stock: 5,
            available: 5,
            price_cents: 15000,
            product_packages: null,
          },
          {
            id: "var-oos",
            sku: "SKU-M",
            gtin: null,
            mpn: null,
            size: "M",
            color: "Gold",
            stock: 0,
            available: 0,
            price_cents: 15000,
            product_packages: null,
          },
        ],
      },
    ];

    mockSupabase.from.mockReturnValue(
      createQueryMock({
        data: products,
        error: null,
      }),
    );

    const { items, error } = await loadFeedItems();
    expect(error).toBe(false);
    expect(items).toHaveLength(2);

    const inStock = items.find((i) => i.id === "prod-1:var-in-stock");
    const outOfStock = items.find((i) => i.id === "prod-1:var-oos");

    expect(inStock?.availability).toBe("in_stock");
    expect(outOfStock?.availability).toBe("out_of_stock");

    // Check Meta CSV spaced values
    const metaCsv = toMetaCsv(items);
    expect(metaCsv).toContain("in stock");
    expect(metaCsv).toContain("out of stock");

    // Check Google XML tags
    const googleXml = toGoogleXml(items);
    expect(googleXml).toContain("<g:availability>in_stock</g:availability>");
    expect(googleXml).toContain("<g:availability>out_of_stock</g:availability>");
  });

  it("(c2) price floor: variant with zero or null price is skipped, never exported as 0.00", async () => {
    const products = [
      {
        id: "prod-price-floor",
        slug: "price-floor-tee",
        title: "Price Floor Tee",
        description: "Price floor check",
        price_cents: 15000,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: false,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: {},
        product_images: [{ url: "https://example.com/img1.jpg", position: 0 }],
        product_variants: [
          {
            id: "var-zero",
            sku: "SKU-ZERO",
            gtin: null,
            mpn: null,
            size: "S",
            color: "Gold",
            stock: 5,
            available: 5,
            price_cents: 0,
            product_packages: null,
          },
          {
            id: "var-null-inherits",
            sku: "SKU-INHERITS",
            gtin: null,
            mpn: null,
            size: "M",
            color: "Gold",
            stock: 5,
            available: 5,
            price_cents: null,
            product_packages: null,
          },
          {
            id: "var-ok",
            sku: "SKU-OK",
            gtin: null,
            mpn: null,
            size: "L",
            color: "Gold",
            stock: 5,
            available: 5,
            price_cents: 15000,
            product_packages: null,
          },
        ],
      },
      {
        id: "prod-null-product-price",
        slug: "null-product-price",
        title: "Null Product Price",
        description: "Variant null + product null",
        price_cents: null,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: false,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: {},
        product_images: [{ url: "https://example.com/img1.jpg", position: 0 }],
        product_variants: [
          {
            id: "var-both-null",
            sku: "SKU-BOTH-NULL",
            gtin: null,
            mpn: null,
            size: "S",
            color: "Black",
            stock: 5,
            available: 5,
            price_cents: null,
            product_packages: null,
          },
        ],
      },
    ];

    mockSupabase.from.mockReturnValue(
      createQueryMock({
        data: products,
        error: null,
      }),
    );

    const { items, skipped, error } = await loadFeedItems();
    expect(error).toBe(false);

    // The zero-price variant is skipped; the null variant inherits the valid
    // product price (150.00 MYR) and exports; nothing exports as "0.00 MYR".
    expect(items.map((i) => i.id).sort()).toEqual(
      ["prod-price-floor:var-null-inherits", "prod-price-floor:var-ok"].sort(),
    );
    expect(items.some((i) => i.price.startsWith("0.00"))).toBe(false);
    expect(
      items.find((i) => i.id === "prod-price-floor:var-null-inherits")?.price,
    ).toBe("150.00 MYR");

    const skippedById = Object.fromEntries(skipped.map((s) => [s.id, s]));
    for (const id of ["prod-price-floor:var-zero", "prod-null-product-price:var-both-null"]) {
      expect(skippedById[id]).toMatchObject({ reason: "zero or missing price" });
    }
  });

  it('(d) price format "129.00 MYR"; XML escaping of a title with & < > " \'', () => {
    const item: FeedItem = {
      id: "p1:v1",
      itemGroupId: "p1",
      title: "Jerseys & \"Kits\" <Pro> 'Gold'",
      description: "High performance & breathable <dri-fit> \"special\" 'edition'",
      link: "https://ilwirsports.app/product/test",
      imageLink: "https://example.com/img.jpg",
      additionalImages: [],
      availability: "in_stock",
      price: "129.00 MYR",
      condition: "new",
      brand: "ILWIR Sports",
    };

    const xml = toGoogleXml([item]);
    expect(xml).toContain("<g:price>129.00 MYR</g:price>");
    expect(xml).toContain(
      "<g:title>Jerseys &amp; &quot;Kits&quot; &lt;Pro&gt; &apos;Gold&apos;</g:title>",
    );
    expect(xml).toContain(
      "<g:description>High performance &amp; breathable &lt;dri-fit&gt; &quot;special&quot; &apos;edition&apos;</g:description>",
    );
  });

  it("(e) identifier_exists: gtin/mpn present -> emitted, no identifier_exists=false; neither + metadata false -> identifier_exists=false", async () => {
    const products = [
      {
        id: "prod-gtin",
        slug: "with-gtin",
        title: "Product With GTIN",
        description: "Desc",
        price_cents: 9900,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: false,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: { identifier_exists: false },
        product_images: [{ url: "https://example.com/img.jpg", position: 0 }],
        product_variants: [
          {
            id: "v1",
            sku: "SKU-1",
            gtin: "0123456789012",
            mpn: "MPN-1",
            size: "L",
            color: "Black",
            stock: 10,
            available: 10,
            price_cents: 9900,
            product_packages: null,
          },
        ],
      },
      {
        id: "prod-no-gtin",
        slug: "no-gtin",
        title: "Custom Bespoke Jersey",
        description: "Custom piece",
        price_cents: 19900,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: false,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: { identifier_exists: false },
        product_images: [{ url: "https://example.com/img.jpg", position: 0 }],
        product_variants: [
          {
            id: "v2",
            sku: "SKU-2",
            gtin: null,
            mpn: null,
            size: "XL",
            color: "Gold",
            stock: 3,
            available: 3,
            price_cents: 19900,
            product_packages: null,
          },
        ],
      },
    ];

    mockSupabase.from.mockReturnValue(
      createQueryMock({
        data: products,
        error: null,
      }),
    );

    const { items } = await loadFeedItems();
    const gtinItem = items.find((i) => i.id === "prod-gtin:v1")!;
    const customItem = items.find((i) => i.id === "prod-no-gtin:v2")!;

    expect(gtinItem.gtin).toBe("0123456789012");
    expect(gtinItem.mpn).toBe("MPN-1");
    expect(gtinItem.identifierExists).toBe(true);

    expect(customItem.gtin).toBeUndefined();
    expect(customItem.mpn).toBeUndefined();
    expect(customItem.identifierExists).toBe(false);

    const xmlGtin = toGoogleXml([gtinItem]);
    expect(xmlGtin).toContain("<g:gtin>0123456789012</g:gtin>");
    expect(xmlGtin).toContain("<g:mpn>MPN-1</g:mpn>");
    expect(xmlGtin).not.toContain("<g:identifier_exists>false</g:identifier_exists>");

    const xmlCustom = toGoogleXml([customItem]);
    expect(xmlCustom).toContain("<g:identifier_exists>false</g:identifier_exists>");
    expect(xmlCustom).not.toContain("<g:gtin>");
  });

  it("(f) ETag CHANGES when a served field changes; ETag STABLE when nothing changes", () => {
    const baseItem: FeedItem = {
      id: "p1:v1",
      itemGroupId: "p1",
      title: "Signal Jersey",
      description: "Initial description",
      link: "https://ilwirsports.app/product/signal-jersey",
      imageLink: "https://example.com/img.jpg",
      additionalImages: [],
      availability: "in_stock",
      price: "129.00 MYR",
      condition: "new",
      brand: "ILWIR Sports",
      size: "M",
      color: "Obsidian",
      gtin: "12345678",
      updatedAt: "2026-08-01T12:00:00Z",
    };

    const meta1 = feedMeta([baseItem], "google-xml");
    const meta2 = feedMeta([baseItem], "google-xml");
    expect(meta1.etag).toBe(meta2.etag);
    expect(meta1.lastModified).toBe(meta2.lastModified);

    // Title change must bust ETag
    const itemWithNewTitle = { ...baseItem, title: "Signal Jersey 2026 Edition" };
    const metaNewTitle = feedMeta([itemWithNewTitle], "google-xml");
    expect(metaNewTitle.etag).not.toBe(meta1.etag);

    // Description change must bust ETag
    const itemWithNewDesc = { ...baseItem, description: "Updated fabric specs" };
    const metaNewDesc = feedMeta([itemWithNewDesc], "google-xml");
    expect(metaNewDesc.etag).not.toBe(meta1.etag);

    // GTIN change must bust ETag
    const itemWithNewGtin = { ...baseItem, gtin: "99999999" };
    const metaNewGtin = feedMeta([itemWithNewGtin], "google-xml");
    expect(metaNewGtin.etag).not.toBe(meta1.etag);

    // Size change must bust ETag
    const itemWithNewSize = { ...baseItem, size: "L" };
    const metaNewSize = feedMeta([itemWithNewSize], "google-xml");
    expect(metaNewSize.etag).not.toBe(meta1.etag);

    // Color change must bust ETag
    const itemWithNewColor = { ...baseItem, color: "Gold" };
    const metaNewColor = feedMeta([itemWithNewColor], "google-xml");
    expect(metaNewColor.etag).not.toBe(meta1.etag);

    // Meta CSV format ETag changes when field changes
    const metaCsv1 = feedMeta([baseItem], "meta-csv");
    const metaCsv2 = feedMeta([itemWithNewTitle], "meta-csv");
    expect(metaCsv2.etag).not.toBe(metaCsv1.etag);

    // Test conditional 304 behavior
    const reqMatch = new Request("https://ilwirsports.app/api/public/store-feed/google.xml", {
      headers: { "if-none-match": meta1.etag },
    });
    const res304 = notModifiedResponse(reqMatch, meta1.etag, meta1.lastModified, "google-xml");
    expect(res304).not.toBeNull();
    expect(res304?.status).toBe(304);

    const reqMismatch = new Request("https://ilwirsports.app/api/public/store-feed/google.xml", {
      headers: { "if-none-match": 'W/"different-etag"' },
    });
    const res200 = notModifiedResponse(reqMismatch, meta1.etag, meta1.lastModified, "google-xml");
    expect(res200).toBeNull();
  });

  it("actual GET and HEAD use only the safe body validator on all three routes",async()=>{
    mockSupabase.from.mockReturnValue(createQueryMock({data:[],error:null}));
    for(const route of [GoogleRoute,MetaRoute,TikTokRoute]){
      const handlers=route.options.server!.handlers as any;
      const url="https://ilwirsports.app/api/public/store-feed/example";
      for(const method of ["GET","HEAD"]){
        const first=await handlers[method]({request:new Request(url,{method})});
        expect(first.status).toBe(200);expect(first.headers.get("last-modified")).toBeNull();
        const etag=first.headers.get("etag")!;
        const fresh=await handlers[method]({request:new Request(url,{method,headers:{"If-None-Match":'"changed"',"If-Modified-Since":"Fri, 01 Jan 2038 00:00:00 GMT"}})});
        expect(fresh.status).toBe(200);
        const cached=await handlers[method]({request:new Request(url,{method,headers:{"If-None-Match":etag}})});
        expect(cached.status).toBe(304);expect(cached.headers.get("last-modified")).toBeNull();
      }
    }
  });
  it("(g) preorder requires an explicit future shipping date; missing or malformed is excluded", async () => {
    const products = [
      {
        id: "prod-preorder-valid",
        slug: "preorder-valid",
        title: "Preorder Jersey Valid Date",
        description: "Dropping next season",
        price_cents: 14900,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: true,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: { availability_date: new Date(Date.now()+7*86400000).toISOString() },
        product_images: [{ url: "https://example.com/img-preorder.jpg", position: 0 }],
        product_variants: [
          {
            id: "v-pre-1",
            sku: "SKU-PRE-1",
            gtin: null,
            mpn: null,
            size: "M",
            color: "Gold",
            stock: 0,
            available: 0,
            price_cents: 14900,
            product_packages: null,
          },
        ],
      },
      {
        id: "prod-preorder-invalid",
        slug: "preorder-invalid",
        title: "Preorder Jersey Without Date",
        description: "No date provided",
        price_cents: 14900,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: true,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: {},
        product_images: [{ url: "https://example.com/img-preorder.jpg", position: 0 }],
        product_variants: [
          {
            id: "v-pre-2",
            sku: "SKU-PRE-2",
            gtin: null,
            mpn: null,
            size: "L",
            color: "Gold",
            stock: 0,
            available: 0,
            price_cents: 14900,
            product_packages: null,
          },
        ],
      },
      {
        id: "prod-preorder-malformed-date",
        slug: "preorder-malformed",
        title: "Preorder Jersey With Malformed Date",
        description: "Bad date provided",
        price_cents: 14900,
        currency: "MYR",
        status: "active",
        is_active: true,
        preorder: true,
        publish_at: null,
        archived_at: null,
        draft_of: null,
        updated_at: "2026-08-01T10:00:00Z",
        video_poster_url: null,
        metadata: { availability_date: "not-a-real-date" },
        product_images: [{ url: "https://example.com/img-preorder.jpg", position: 0 }],
        product_variants: [
          {
            id: "v-pre-3",
            sku: "SKU-PRE-3",
            gtin: null,
            mpn: null,
            size: "XL",
            color: "Gold",
            stock: 0,
            available: 0,
            price_cents: 14900,
            product_packages: null,
          },
        ],
      },
    ];

    mockSupabase.from.mockReturnValue(
      createQueryMock({
        data: products,
        error: null,
      }),
    );

    const { items, skipped, error } = await loadFeedItems();
    expect(error).toBe(false);

    expect(items).toHaveLength(1);
    expect(skipped).toHaveLength(2);
    expect(skipped.every(s=>s.reason.includes("preorder shipping date"))).toBe(true);
    expect(items[0].availability).toBe("preorder");
    expect(items[0].availabilityDate).toBe(products[0].metadata.availability_date);
    const xml=toGoogleXml(items);
    expect(xml).toContain("<g:availability>preorder</g:availability>");
    expect(xml).toContain("<g:availability_date>"+items[0].availabilityDate+"</g:availability_date>");
    expect(xml).not.toContain("prod-preorder-invalid");
    expect(xml).not.toContain("prod-preorder-malformed");
    // Meta CSV verification
    const metaCsv = toMetaCsv(items);
    expect(metaCsv).toContain("preorder");

    // TikTok CSV verification
    const tiktokCsv = toTikTokCsv(items);
    expect(tiktokCsv).toContain("preorder");
  });
});
