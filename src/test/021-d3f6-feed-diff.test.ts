import { beforeEach, describe, expect, it, vi } from "vitest";

const PRODUCT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbbbb".slice(0, 36);

const fixture = vi.hoisted(() => ({
  items: [] as Array<Record<string, unknown>>,
  products: [] as Array<Record<string, unknown>>,
  productsError: null as { message: string } | null,
  feedError: false,
  inArgs: [] as string[][],
}));

// Run the real handler without the framework's build-time RPC extraction.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: (...args: any[]) => unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/store-feed.server", async () => ({
  loadFeedItems: async () => ({ items: fixture.items, skipped: [], error: fixture.feedError }),
  feedMeta: () => ({etag:'fixture',lastModified:'fixture'}),
}));

// PostgREST double. `products.id` is a uuid column: feeding it the composite
// "<uuid>:<packageCode>" makes it reject the whole read. The pre-fix code did
// exactly that, so this double reproduces the production failure faithfully.
vi.mock("@/lib/store-public-client.server",()=>({getPublicStoreClient:()=>({
 from:(table:string)=>{
  if(table!=="store_public_products")throw new Error("Unexpected table "+table);
  let ids:string[]=[];
  const q:any={select:(_cols:string,opts:{count:string})=>{expect(opts.count).toBe("exact");return q;},in:(_col:string,values:string[])=>{ids=values;fixture.inArgs.push(ids);return q;},order:()=>q,range:async(from:number,to:number)=>{
   if(fixture.productsError)return {data:null,error:fixture.productsError,count:null};
   if(ids.some(id=>id.includes(":")))return {data:null,error:{message:"invalid uuid"},count:null};
   const rows=fixture.products.filter(p=>ids.includes(String(p.id)));
   return {data:rows.slice(from,to+1),error:null,count:rows.length};
  }};return q;
 }
})}));
vi.mock("@/lib/store-public-catalogue.server",async(importOriginal)=>{
 const actual=await importOriginal<typeof import("@/lib/store-public-catalogue.server")>();
 return {...actual,hydratePublicProductChildren:async(_client:unknown,rows:unknown[])=>rows};
});
const SHIPPING_DATE=new Date(Date.now()+7*86400000).toISOString();
function feedItem(groupId: string, title: string) {
  return {
    id: groupId.split(":")[0]+":default-variant",
    itemGroupId: groupId,
    title,
    price: "120.00 MYR",
    availability: "in_stock",
    imageLink: "https://cdn.test/x.jpg",
  };
}

function adminClient() {
  return {
    rpc: (_fn: string, _args: Record<string, unknown>) => Promise.resolve({ data: true, error: null }),
  };
}

describe("D3-F6: feed diff must split the composite itemGroupId and surface read errors", () => {
  beforeEach(() => {
    fixture.items = [];
    fixture.products = [];
    fixture.productsError = null;
    fixture.feedError = false;
    fixture.inArgs = [];
  });

  it("resolves the storefront row for a packaged product (<uuid>:<package>)", async () => {
    fixture.items = [feedItem(`${PRODUCT_ID}:PKG-STD`, "Pro Jersey")];
    fixture.products = [
      {
        id: PRODUCT_ID,
        slug: "pro-jersey",
        title: "Pro Jersey",
        description: "d",
        price_cents: 12000,
        currency: "MYR",
        product_variants: [{ id:"default-variant", stock: 9,available:3,package_id:"pkg",product_packages:{code:"PKG-STD"} }],
      },
    ];
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    const res: any = await (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } });

    const row = res.rows[0];
    // Pre-fix this was null for every packaged row ("Product no longer live").
    expect(row.storefront).not.toBeNull();
    expect(row.storefront.title).toBe("Pro Jersey");
    expect(row.storefront.price).toBe("120.00 MYR");
    expect(row.storefront.stock).toBe(3);
  });

  it("fails closed when the feed source is unavailable, without fabricating empty previews", async () => {
    fixture.feedError=true;
    const {getFeedDiff}=await import("@/lib/store-feed-diff.functions");
    const {getStoreFeedPreview}=await import("@/lib/store-feed.functions");
    const context={supabase:adminClient(),userId:"u1"};
    await expect((getFeedDiff as any)({context})).rejects.toThrow("Public catalogue feed is unavailable");
    await expect((getStoreFeedPreview as any)({context,data:{limit:5}})).rejects.toThrow("Public catalogue feed is unavailable");
    expect(fixture.inArgs).toHaveLength(0);
  });

  it("only ever sends bare uuids to products.id", async () => {
    fixture.items = [
      feedItem(`${PRODUCT_ID}:PKG-STD`, "Pro Jersey"),
      feedItem(`${PRODUCT_ID}:PKG-PRO`, "Pro Jersey"),
      feedItem(OTHER_ID, "Socks"),
    ];
    fixture.products = [{ id: PRODUCT_ID, title: "Pro Jersey", price_cents: 12000, currency: "MYR", product_variants: [] }];
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    await (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } });

    expect(fixture.inArgs).toHaveLength(1);
    const ids = fixture.inArgs[0];
    expect(ids.some((id) => id.includes(":"))).toBe(false);
    // De-duplicated: the two package variants of one product collapse to one id.
    expect(ids).toEqual([PRODUCT_ID, OTHER_ID]);
  });

  it("throws when the products read fails instead of silently returning null storefronts", async () => {
    fixture.items = [feedItem(`${PRODUCT_ID}:PKG-STD`, "Pro Jersey")];
    fixture.productsError = { message: "connection terminated unexpectedly" };
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    await expect(
      (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } }),
    ).rejects.toThrow("Current public catalogue read failed");
  });

  it("compares a package variant row with its own price and stock, not the product base", async () => {
    const VARIANT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    fixture.items = [
      {
        ...feedItem(`${PRODUCT_ID}:PKG-PRO`, "Pro Jersey · The Match Kit · M"),
        id: `${PRODUCT_ID}:${VARIANT_ID}`,
        price: "119.00 MYR",
        availability: "preorder", availabilityDate:SHIPPING_DATE,
      },
    ];
    fixture.products = [
      {
        id: PRODUCT_ID,
        title: "Pro Jersey",
        price_cents: 7900, preorder:true,metadata:{availability_date:SHIPPING_DATE},
        currency: "MYR",
        product_variants: [
          { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", stock: 5, available:5, price_cents: null },
          { id: VARIANT_ID, stock: 0, available:0, price_cents: 11900,package_id:"pkg",product_packages:{code:"PKG-PRO"} },
        ],
      },
    ];
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    const res: any = await (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } });

    const row = res.rows[0];
    expect(row.storefront).toMatchObject({ price: "119.00 MYR", stock: 0 });
    expect(row.meta.availability).toBe("preorder");
    expect(row.warnings).toEqual([]);
  });

  it("negative control: a variant priced differently from the feed is still flagged", async () => {
    const VARIANT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    fixture.items = [
      { ...feedItem(`${PRODUCT_ID}:PKG-PRO`, "Pro Jersey · M"), id: `${PRODUCT_ID}:${VARIANT_ID}` },
    ];
    fixture.products = [
      {
        id: PRODUCT_ID,
        title: "Pro Jersey",
        price_cents: 12000,
        currency: "MYR",
        product_variants: [{ id: VARIANT_ID, stock: 2, available:2, price_cents: 9900,package_id:"pkg",product_packages:{code:"PKG-PRO"} }],
      },
    ];
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    const res: any = await (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } });

    expect(res.rows[0].warnings).toEqual(["Price differs from storefront"]);
  });
});
