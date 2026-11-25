// @vitest-environment node
import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {normalizeLiveStorefrontHome} from "@/components/store/useStorefrontData";

const route=readFileSync("src/routes/_tabs.store.tsx","utf8");
const storefront=readFileSync("src/components/store/Storefront.tsx","utf8");
const hook=readFileSync("src/components/store/useStorefrontData.ts","utf8");
const publicFn=readFileSync("src/lib/store.functions.ts","utf8");

describe("Spec036 R224: same public source for store SSR and browser",()=>{
 it("reuses full normalized source prices, available stock, metadata and status",()=>{
   const row={
     id:"real-1",slug:"ilwir-obsidian-energy",title:"ILWIR Obsidian Energy",
     price_cents:7900,currency:"MYR",status:"published",product_kind:"physical",
     preorder:true,fulfillment_type:"physical",
     metadata:{limited_drop:true, seo_title:"ILWIR official"},
     badges:["new"],
     total_stock:12,
     product_variants:[{
       id:"v1",size:"M",color:"black",stock:12,available:3,
       price_cents:7505,sku:"OB-M",product_packages:null,
     }],
     product_images:[{url:"https://ilwirsports.app/og-default.jpg",position:1}],
   };
   const result=normalizeLiveStorefrontHome([row],{collections:[],sections:[]});
   expect(result.products).toHaveLength(1);
   const item=result.products[0];
   expect(item).toMatchObject({
     id:"real-1",slug:"ilwir-obsidian-energy",title:"ILWIR Obsidian Energy",
     price_cents:7900,currency:"MYR",status:"published",preorder:true,
     total_stock:12,badges:["new"],metadata:{limited_drop:true,seo_title:"ILWIR official"},
   });
   expect(item.product_variants?.[0]).toMatchObject({
      price_cents:7505,available:3,stock:12,size:"M",
   });
 });
 it("normalizes only the existing public collections and sections",()=>{
   const home=normalizeLiveStorefrontHome([],{sections:[{
     id:"section-1",kind:"hero",payload:{headline:"Real launch",cta_href:"/product/real"},
   }],collections:[{id:"c1",slug:"football",title:"Football kits"}]});
   expect(home.products).toHaveLength(0);
   expect(home.collections).toEqual([{
     id:"c1",slug:"football",title:"Football kits",image_url:null,sort:null,
   }]);
   expect(home.sections).toEqual([{
     id:"section-1",kind:"hero",headline:"Real launch",sub:null,
     image_url:null,cta_label:null,cta_href:"/product/real",featured_product_id:null,sort:null,
   }]);
 });
 it("does not invent products from provider failures or malformed data",()=>{
   for(const input of [null,undefined,{},false,"error"]){
     const home=normalizeLiveStorefrontHome(input,null);
     expect(home).toEqual({products:[],collections:[],sections:[],
       contentError:{code:"homepage_unavailable",stage:"transport"}});
   }
 });
 it("renders only released public-view catalog, without preview/draft leakage",()=>{
   expect(publicFn).toContain("PUBLIC_PRODUCTS_VIEW");
   expect(publicFn).toContain("hydratePublicProductChildren(publicClient, rows)");
   expect(route).toContain("fetchLiveStorefrontHome().catch(() => null)");
   expect(hook).toContain('live({ data: { sort: "new", limit: 40 } })');
   expect(hook).toContain("return fetchLiveStorefrontHome(live, liveContent)");
   expect(route).not.toContain("catch(() => ({ sections: [], collections: [] }))");
   expect(hook).not.toContain("catch(() => ({ sections: [], collections: [] }))");
   expect(route).toContain("SSR_LOADER_DEADLINE_MS");
   expect(route).toContain("withDeadline(read, SSR_LOADER_DEADLINE_MS, null");
   expect(hook).toContain('initialData: source === "live" ? (initialHome ?? undefined) : undefined');
   expect(route).not.toContain("getPreviewStorefront()");
   expect(route).not.toContain("supabaseAdmin.from(\"products\")");
 });
 it("makes no-JS product cards visible without disabling hydrated animations",()=>{
   expect(route).toContain("<noscript>");
   expect(route).toContain("[data-ilwir-store-reveal]");
   expect(route).toContain("opacity: 1 !important");
   expect(route).toContain("initialHome={publicCatalog}");
   expect(storefront).toContain('data-ilwir-store-reveal=""');
   expect(storefront).toContain('initial={{ opacity: 0, y: 14 }}');
   expect(storefront).toContain("whileInView");
   expect(storefront).toMatch(/\buseStorefrontHome\(\s*source\s*,\s*initialHome\s*,?\s*\)/);
   expect(hook).toContain("normalizeLiveStorefrontHome(rows, content)");
 });
});
