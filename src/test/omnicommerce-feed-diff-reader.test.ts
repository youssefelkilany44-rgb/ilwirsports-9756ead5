import {beforeEach,describe,expect,it,vi} from "vitest";
const h=vi.hoisted(()=>({items:[] as any[],tables:{} as Record<string,any[]>,reads:[] as any[],fault:""}));
vi.mock("@/lib/store-feed.server",()=>({loadFeedItems:async()=>({items:h.items,skipped:[],error:false})}));
vi.mock("@/lib/store-public-client.server",()=>({getPublicStoreClient:()=>({from:(table:string)=>{
 let key="",ids:string[]=[],columns="",countMode="";
 const q:any={select:(c:string,o:{count:string})=>{columns=c;countMode=o.count;return q;},in:(k:string,v:string[])=>{key=k;ids=v;return q;},order:()=>q,range:async(from:number,to:number)=>{
  h.reads.push({table,columns,countMode,key,ids});
  if(!(table in h.tables))throw new Error("private table forbidden");
  const rows=h.tables[table].filter(r=>ids.includes(r[key]));
  return {data:rows.slice(from,Math.min(to+1,from+1)),error:table===h.fault?{message:"source unavailable"}:null,count:rows.length};
 }};return q;
}})}));
import {readFeedDiff,compareFeedRows} from "@/lib/store-feed-diff.server";
const p={id:"p",slug:"kit",title:"Kit",currency:"MYR",price_cents:7900,billing_model:"one_time",preorder:false};
const v={id:"v",product_id:"p",price_cents:11000,stock:7,available:0,package_id:"pkg"};
const item={id:"p:v",itemGroupId:"p:package",title:"Kit \u00b7 M",price:"110.00 MYR",availability:"out_of_stock",imageLink:"https://example.invalid/kit.jpg"};
describe("shared feed reconciliation source",()=>{
 beforeEach(()=>{
  h.items=[item];h.reads=[];h.fault="";
  h.tables={store_public_products:[p],store_public_product_variants:[v,{...v,id:"other",available:3}],store_public_product_images:[{id:"i",product_id:"p",url:item.imageLink}],store_public_product_packages:[{id:"pkg",product_id:"p",code:"package",price_cents:12000}]};
 });
 it("uses all paginated public children, exact variant sellable stock and variant price",async()=>{
  const r=await readFeedDiff();
  expect(r.rows[0].storefront).toMatchObject({price:"110.00 MYR",stock:0,availability:"out_of_stock"});
  expect(r.mismatches).toBe(0);
  expect(h.reads.filter(x=>x.table==="store_public_product_variants")).toHaveLength(2);
  expect(h.reads.every(x=>x.countMode==="exact")).toBe(true);
  expect(r.basis).toBe("current_public_projection_not_provider_receipt");
  expect(r.coverage).toBe("included_feed_rows_only");
 });
 it("never treats missing variant or unknown derived stock as matching",async()=>{
  h.tables.store_public_product_variants=[{...v,id:"other"}];
  expect((await readFeedDiff()).rows[0].warnings).toContain("Public product or exact variant unavailable");
  h.tables.store_public_product_variants=[{...v,available:null}];
  const r=await readFeedDiff();
  expect(r.rows[0].storefront?.stock).toBeNull();
  expect(r.rows[0].warnings).toContain("Storefront availability unverified");
 });
 it("flags stale availability, invalid currency, and removed product",async()=>{
  h.items=[{...item,availability:"in_stock"}];
  expect((await readFeedDiff()).rows[0].warnings).toContain("Availability differs from live stock");
  h.tables.store_public_products=[{...p,currency:null}];
  expect((await readFeedDiff()).rows[0].warnings).toContain("Storefront price unverified");
  h.tables.store_public_products=[];
  expect((await readFeedDiff()).mismatches).toBe(1);
 });
 it("flags wrong or missing public package even if price/stock agree",async()=>{
  h.items=[{...item,itemGroupId:"p:wrong"}];
  expect((await readFeedDiff()).rows[0].warnings).toContain("Package group differs from storefront");
  h.items=[item];h.tables.store_public_product_packages=[];
  expect((await readFeedDiff()).rows[0].warnings).toContain("Package group differs from storefront");
 });
 it("a child query failure is not a successful empty reconciliation",async()=>{
  h.fault="store_public_product_variants";
  await expect(readFeedDiff()).rejects.toMatchObject({code:"read_failed"});
 });
 it("compares preorder independently rather than trusting feed preorder label",()=>{
  const row=compareFeedRows([{...item,availability:"preorder",availabilityDate:"2027-01-01"}] as any,[{...p,product_variants:[v]}],Date.parse("2026-11-25T04:00:00Z"))[0];
  expect(row.warnings).toContain("Availability differs from live stock");
  expect(row.warnings).toContain("Preorder shipping date differs from storefront");
 });
});
