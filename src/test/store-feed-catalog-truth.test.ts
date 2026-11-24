import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  loadFeedItems,
  type FeedItem,
  toGoogleXml,
  toMetaCsv,
  toTikTokCsv,
} from "@/lib/store-feed.server";
import {
  PUBLIC_PRODUCT_COLUMNS,
  PUBLIC_PRODUCT_COLUMNS_WITH_CAPABILITIES,
  PUBLIC_PRODUCTS_VIEW,
} from "@/lib/store-public-catalogue.server";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  hydratePublicProductChildren: vi.fn(),
}));

vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({ from: mocks.from }),
}));

vi.mock("@/lib/store-public-catalogue.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/store-public-catalogue.server")>();
  return {
    ...actual,
    hydratePublicProductChildren: mocks.hydratePublicProductChildren,
  };
});

function createQueryMock(result: { data: unknown[] | null; error: Error | null }) {
  return {
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockImplementation(async (from:number,to:number)=>({...result,data:result.data?.slice(from,to+1)??null,count:result.data?.length??null})),
  };
}

function publicProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: "product-valid",
    slug: "valid-product",
    title: "Valid Product",
    description: "A real product description.",
    price_cents: 9999,
    currency: "MYR",
    metadata: {},
    preorder: false,
    video_poster_url: null,
    product_images: [{ url: "https://cdn.example.com/valid.jpg", position: 0 }],
    product_variants: [
      {
        id: "variant-valid",
        gtin: null,
        mpn: null,
        size: "M",
        color: "Obsidian",
        stock: 2,
        available: 2,
        price_cents: 12345,
        product_packages: null,
      },
    ],
    ...overrides,
  };
}

const base: FeedItem = {
  id: "product:variant",
  itemGroupId: "product",
  title: "ILWIR Training Hoodie · M · Obsidian",
  description: "A real training hoodie description.",
  link: "https://ilwirsports.app/product/training-hoodie",
  imageLink: "https://cdn.example.com/hoodie.jpg",
  additionalImages: [],
  availability: "in_stock",
  price: "149.00 MYR",
  condition: "new",
  brand: "ILWIR Sports",
  productType: "Apparel > Training > Hoodies",
  googleProductCategory: "Apparel & Accessories > Clothing > Outerwear",
  size: "M",
  color: "Obsidian",
  gender: "unisex",
  ageGroup: "adult",
  material: "Cotton blend",
};

describe("Store feed catalog truth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hydratePublicProductChildren.mockImplementation(
      async (_client: unknown, products: unknown[]) => products,
    );
  });

  it("reads products through the explicit public catalogue projection", async () => {
    const query = createQueryMock({ data: [], error: null });
    mocks.from.mockReturnValue(query);

    await loadFeedItems();

    expect(mocks.from).toHaveBeenCalledWith(PUBLIC_PRODUCTS_VIEW);
    // Spec 015: the feed asks for the capability columns through the shared
    // helper (which falls back to the base projection if the migration that
    // adds them has not been applied). Either way it is an explicit column
    // list — never `select *`.
    const selectArg = (query.select as unknown as { mock: { calls: string[][] } }).mock.calls[0][0];
    expect(query.select).toHaveBeenCalledWith(PUBLIC_PRODUCT_COLUMNS_WITH_CAPABILITIES,{count:"exact"});
    expect(selectArg).toBe(PUBLIC_PRODUCT_COLUMNS_WITH_CAPABILITIES);
    expect(selectArg).toContain(PUBLIC_PRODUCT_COLUMNS);
    expect(selectArg).not.toBe("*");
  });

  it("skips products missing slug, title, primary image, or verified variants", async () => {
    const products = [
      publicProduct({ id: "missing-slug", slug: null }),
      publicProduct({ id: "missing-title", title: null }),
      publicProduct({
        id: "missing-image",
        product_images: [],
        video_poster_url: null,
      }),
      publicProduct({ id: "missing-variants", product_variants: [] }),
      publicProduct({ id: "kept-product", slug: "kept-product", title: "Kept Product" }),
    ];
    mocks.from.mockReturnValue(createQueryMock({ data: products, error: null }));

    const result = await loadFeedItems();

    expect(result.error).toBe(false);
    expect(result.items.map((item) => item.id)).toEqual(["kept-product:variant-valid"]);
    expect(result.skipped).toEqual(
      expect.arrayContaining([
        { id: "missing-slug", slug: null, title: "Valid Product", reason: "missing slug/title" },
        { id: "missing-title", slug: "valid-product", title: null, reason: "missing slug/title" },
        { id: "missing-image", slug: "valid-product", title: "Valid Product", reason: "no image" },
        {
          id: "missing-variants",
          slug: "valid-product",
          title: "Valid Product",
          reason: "no variants with verified stock",
        },
      ]),
    );

    const xml = toGoogleXml(result.items);
    expect(xml).toContain("<g:id>kept-product:variant-valid</g:id>");
    expect(xml).not.toContain("missing-slug");
    expect(xml).not.toContain("missing-title");
    expect(xml).not.toContain("missing-image");
    expect(xml).not.toContain("missing-variants");
  });

  it("excludes free products even with an inconsistent positive variant; unknown stock is not out of stock", async () => {
    const free = publicProduct({id:"free",billing_model:"free",price_cents:999});
    const zero = publicProduct({id:"zero",price_cents:0});
    const unknown = publicProduct({id:"unknown",product_variants:[{id:"v",price_cents:1000,stock:7,available:null}]});
    const reserved = publicProduct({id:"reserved",product_variants:[{id:"v",price_cents:1000,stock:7,available:0}]});
    mocks.from.mockReturnValue(createQueryMock({data:[free,zero,unknown,reserved],error:null}));
    const result=await loadFeedItems();
    expect(result.items.map(i=>[i.id,i.availability])).toEqual([["reserved:v","out_of_stock"]]);
    expect(result.skipped.map(s=>s.reason)).toContain("free product excluded from commercial feed");
    expect(result.skipped.map(s=>s.reason)).toContain("sellable availability unverified");
    for(const text of [toGoogleXml(result.items),toMetaCsv(result.items),toTikTokCsv(result.items)]){
      expect(text).not.toContain("free:");
      expect(text).not.toContain("zero:");
      expect(text).not.toContain("unknown:");
    }
  });

  it("uses variant price and sellable stock for exported price and availability", async () => {
    const product = publicProduct({
      price_cents: 999,
      product_variants: [
        {
          id: "variant-stocked",
          gtin: null,
          mpn: null,
          size: "M",
          color: "Obsidian",
          stock: 4,
          available: 4,
          price_cents: 1250,
          product_packages: null,
        },
        {
          id: "variant-sold-out",
          gtin: null,
          mpn: null,
          size: "L",
          color: "Obsidian",
          stock: 0,
          available: 0,
          price_cents: 1575,
          product_packages: null,
        },
      ],
    });
    mocks.from.mockReturnValue(createQueryMock({ data: [product], error: null }));

    const result = await loadFeedItems();

    expect(result.error).toBe(false);
    expect(result.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "product-valid:variant-stocked",
          price: "12.50 MYR",
          availability: "in_stock",
        }),
        expect.objectContaining({
          id: "product-valid:variant-sold-out",
          price: "15.75 MYR",
          availability: "out_of_stock",
        }),
      ]),
    );
  });

  it("surfaces public child hydration errors instead of returning an empty success", async () => {
    mocks.from.mockReturnValue(createQueryMock({ data: [publicProduct()], error: null }));
    mocks.hydratePublicProductChildren.mockRejectedValueOnce(
      new Error("product variants read failed"),
    );

    const result = await loadFeedItems();

    expect(result).toEqual({
      items: [],
      skipped: [],
      error: true,
      errorMessage: "product variants read failed",
    });
  });

  it("never claims identifiers are absent unless an admin confirmed it", () => {
    const unknown = toGoogleXml([base]);
    expect(unknown).not.toContain("<g:identifier_exists>");
    expect(unknown).not.toContain("<g:mpn>");

    const confirmedNone = toGoogleXml([{ ...base, identifierExists: false }]);
    expect(confirmedNone).toContain("<g:identifier_exists>false</g:identifier_exists>");
  });

  it("emits manufacturer identifiers and apparel attributes without inventing them", () => {
    const xml = toGoogleXml([{ ...base, gtin: "1234567890123", mpn: "ILW-HOOD-OBS-M" }]);
    expect(xml).toContain("<g:gtin>1234567890123</g:gtin>");
    expect(xml).toContain("<g:mpn>ILW-HOOD-OBS-M</g:mpn>");
    expect(xml).toContain("<g:gender>unisex</g:gender>");
    expect(xml).toContain("<g:age_group>adult</g:age_group>");
    expect(xml).not.toContain("<g:identifier_exists>false</g:identifier_exists>");
  });

  it("maps category and apparel truth into Meta and TikTok CSVs", () => {
    const meta = toMetaCsv([base]);
    const tiktok = toTikTokCsv([base]);
    for (const csv of [meta, tiktok]) {
      expect(csv).toContain("google_product_category");
      expect(csv).toContain("age_group");
      expect(csv).toContain("material");
      expect(csv).toContain("Apparel & Accessories > Clothing > Outerwear");
      expect(csv).toContain("unisex");
      expect(csv).toContain("adult");
    }
  });

  it("never invents in-stock availability for a product without variants", () => {
    const source = readFileSync("src/lib/store-feed.server.ts", "utf8");
    expect(source).toContain('reason: "no variants with verified stock"');
    expect(source).not.toMatch(/else\s*\{[\s\S]*?availability:\s*"in_stock"/);
  });
});
