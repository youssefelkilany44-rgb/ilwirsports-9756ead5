import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Live 2026-10-20: `feed_preview_diff` returned "[read_failed] Could not read
 * products" on every call. The feed's `itemGroupId` is `<productUuid>:<packageCode>`
 * (or the bare product uuid), so it was passed straight to `products.in("id", …)`,
 * which Postgres rejects as an invalid uuid. The product id is the part before ":".
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRODUCT_ID = "fcab8016-5601-4470-92fe-851983087dfb";

const mocks = vi.hoisted(() => ({
  loadFeedItems: vi.fn(),
  productsIn: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: vi.fn(async () => ({ ok: true })),
  guardError: vi.fn(),
  errorResult: (text: string, code: string) => ({ error: { text, code } }),
  jsonResult: (payload: unknown) => ({ payload }),
}));

vi.mock("@/lib/store-feed.server", () => ({
  loadFeedItems: mocks.loadFeedItems,
}));

const SHIPPING_DATE=new Date(Date.now()+7*86400000).toISOString();
vi.mock("@/lib/store-public-client.server",()=>({getPublicStoreClient:()=>({
 from:(table:string)=>{
  if(table!=="store_public_products")throw new Error("Unexpected table "+table);
  let ids:string[]=[];
  const q:any={select:()=>q,in:(col:string,values:string[])=>{ids=values;mocks.productsIn(col,values);return q;},order:()=>q,range:async()=>{
   if(ids.some(id=>!UUID.test(id)))return {data:null,error:{message:"invalid uuid"},count:null};
   return {data:[{id:PRODUCT_ID,slug:"ilwir-obsidian-energy",title:"ILWIR Obsidian Energy",price_cents:7900,currency:"MYR",preorder:true,metadata:{availability_date:SHIPPING_DATE},product_variants:[{id:"5d302f7b-9688-463e-b378-78533e448df6",stock:7,available:0,price_cents:null,package_id:"s",product_packages:{code:"signal-jersey"}},{id:"0d7cef3b-c5ed-4414-8be0-c86e16187d0c",stock:0,available:0,price_cents:11900,package_id:"m",product_packages:{code:"match-kit"}}]}],error:null,count:1};
  }};return q;
 }
})}));
vi.mock("@/lib/store-public-catalogue.server",async(importOriginal)=>{
 const actual=await importOriginal<typeof import("@/lib/store-public-catalogue.server")>();
 return {...actual,hydratePublicProductChildren:async(_client:unknown,rows:unknown[])=>rows};
});
const feedItem = {
  id: `${PRODUCT_ID}:5d302f7b-9688-463e-b378-78533e448df6`,
  itemGroupId: `${PRODUCT_ID}:signal-jersey`,
  title: "ILWIR Obsidian Energy · The Signal Jersey · S · Black / Emerald / Gold",
  price: "79.00 MYR",
  availability: "preorder", availabilityDate:SHIPPING_DATE,
  imageLink: "https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png",
};

async function runTool(args: { only_mismatches?: boolean } = {}) {
  const mod: any = await import("@/lib/mcp/tools/feed-preview-diff");
  return mod.default.handler(args, {} as any);
}

describe("feed_preview_diff reads storefront products by the product uuid", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.productsIn.mockClear();
    mocks.loadFeedItems.mockResolvedValue({ items: [feedItem], skipped: [], error: false });
  });

  it("queries products with plain uuids, never the composite itemGroupId", async () => {
    await runTool();

    expect(mocks.productsIn).toHaveBeenCalledTimes(1);
    const [column, ids] = mocks.productsIn.mock.calls[0];
    expect(column).toBe("id");
    expect(ids).toEqual([PRODUCT_ID]);
  });

  it("returns rows instead of read_failed, and compares the storefront price", async () => {
    const result: any = await runTool();

    expect(result.error).toBeUndefined();
    expect(result.payload.rows).toHaveLength(1);
    expect(result.payload.rows[0].storefront).toMatchObject({ price: "79.00 MYR" });
    expect(result.payload.rows[0].warnings).toEqual([]);
  });

  it("negative control: a price drift between feed and storefront is reported", async () => {
    mocks.loadFeedItems.mockResolvedValue({
      items: [{ ...feedItem, price: "69.00 MYR" }], skipped: [], error: false,
    });

    const result: any = await runTool({ only_mismatches: true });

    expect(result.payload.rows).toHaveLength(1);
    expect(result.payload.rows[0].warnings).toContain("Price differs from storefront");
  });

  it("compares a package variant against its own price, not the product base price", async () => {
    mocks.loadFeedItems.mockResolvedValue({
      items: [{
        ...feedItem,
        id: `${PRODUCT_ID}:0d7cef3b-c5ed-4414-8be0-c86e16187d0c`,
        itemGroupId: `${PRODUCT_ID}:match-kit`,
        title: "ILWIR Obsidian Energy · The Match Kit · XS · Black / Emerald / Gold",
        price: "119.00 MYR",
      }],
      skipped: [],
      error: false,
    });

    const result: any = await runTool();

    expect(result.payload.rows[0].storefront).toMatchObject({ price: "119.00 MYR", stock: 0 });
    expect(result.payload.rows[0].warnings).toEqual([]);
    expect(result.payload.mismatches).toBe(0);
  });

  it("shows preorder for Meta and TikTok, matching the published CSV feeds", async () => {
    const result: any = await runTool();

    expect(result.payload.rows[0].meta.availability).toBe("preorder");
    expect(result.payload.rows[0].tiktok.availability).toBe("preorder");
  });

  it("negative control: an in-stock feed row for a sold-out variant is still reported", async () => {
    mocks.loadFeedItems.mockResolvedValue({
      items: [{ ...feedItem, availability: "in_stock" }], skipped: [], error: false,
    });

    const result: any = await runTool({ only_mismatches: true });

    expect(result.payload.rows[0].warnings).toContain("Availability differs from live stock");
    expect(result.payload.rows[0].meta.availability).toBe("in stock");
  });
});
