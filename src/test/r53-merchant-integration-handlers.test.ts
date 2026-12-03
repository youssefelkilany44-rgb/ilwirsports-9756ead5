import {beforeEach, describe, expect, it, vi} from "vitest";
import {z} from "zod";
import * as admin from "@/lib/mcp/tools/_admin";
import * as staff from "@/lib/mcp/tools/_staff";
import * as auth from "@/lib/staff-guard.server";
import * as feeds from "@/lib/store-feed.server";
import * as quotes from "@/lib/commerce-quote.server";
import {COMMERCE_QUOTE_VERSION} from "@/lib/commerce-quote";
import channel from "@/lib/mcp/tools/store-reconcile-channel-prices";
import tax from "@/lib/mcp/tools/store-preview-tax";
const ctx={isAuthenticated:()=>true,getUserId:()=>"actor"} as any;
const item:feeds.FeedItem={id:"item",itemGroupId:"product",title:"Kit",description:"Fixture",link:"https://ilwirsports.app/product/kit",imageLink:"https://example.com/kit.jpg",additionalImages:[],availability:"in_stock",price:"79.05 MYR",condition:"new",brand:"ILWIR"};
const request={items:[{variant_id:"00000000-0000-4000-8000-000000000001",quantity:1}],shipping_country:"MY",checkout_currency:undefined,reward_code:undefined,selected_gift_variant_id:undefined};
const check=(tool:any,r:any)=>expect(z.object(tool.outputSchema).strict().safeParse(r.structuredContent).success).toBe(true);
beforeEach(()=>{
 vi.restoreAllMocks();
 vi.spyOn(admin,"requireAdmin").mockResolvedValue({ok:true,userId:"actor"});
 vi.spyOn(staff,"requireStaff").mockResolvedValue({ok:true,userId:"actor",role:"store_manager"});
 vi.spyOn(auth,"assertStaff").mockResolvedValue(["store_manager"]);
 vi.spyOn(feeds,"loadFeedItems").mockResolvedValue({items:[item],skipped:[],error:false});
 vi.spyOn(quotes,"resolveCommerceQuote").mockResolvedValue({quote_version:COMMERCE_QUOTE_VERSION,currency:"MYR",tax_cents:0,grand_total_cents:7905,quote_hash:"a".repeat(64)} as any);
});
describe("recovered merchant read tool handlers",()=>{
 it("compares mapped observed prices with canonical source, no provider verification claim",async()=>{
   const r=await channel.handler({channel:"tiktok",mode:"compare_snapshot",feed_label:undefined,content_language:undefined,snapshot:[{offer_id:"external",local_offer_id:"item",price:"79.05 USD",availability:"in_stock"}]},ctx) as any;
   check(channel,r);expect(r.structuredContent.channel_reconciliation).toMatchObject({counts_complete:false,source:"caller_supplied_snapshot_not_provider_verified",rows:[{price_state:"currency_mismatch",availability_state:"match"}]});
 });
 it("reports invalid previews separately and rejects duplicate local IDs",async()=>{
   vi.mocked(feeds.loadFeedItems).mockResolvedValueOnce({items:[{...item,link:"https://outside.example/kit"}],skipped:[],error:false});
   const input={channel:"google_merchant",mode:"preview_google_inputs",snapshot:undefined,feed_label:"MY",content_language:"en"} as const;
   const r=await channel.handler(input,ctx) as any;check(channel,r);expect(r.structuredContent.merchant_product_inputs).toMatchObject({invalid_previews:1,counts_complete:false,items:[{product_input:null}]});
   vi.mocked(feeds.loadFeedItems).mockResolvedValueOnce({items:[item,item],skipped:[],error:false});
   expect((await channel.handler(input,ctx) as any).structuredContent.error.code).toBe("backend_contract_error");
 });
 it("requires admin before reading catalog",async()=>{
   vi.mocked(admin.requireAdmin).mockResolvedValueOnce({ok:false,code:"forbidden",error:"Denied"});
   expect((await channel.handler({channel:"tiktok",mode:"compare_snapshot",snapshot:undefined,feed_label:undefined,content_language:undefined},ctx) as any).structuredContent.error.code).toBe("forbidden");
   expect(feeds.loadFeedItems).not.toHaveBeenCalled();
 });
 it("tax preview calls canonical quote for guest with alerts suppressed",async()=>{
   const r=await tax.handler(request,ctx) as any;check(tax,r);
   expect(r.structuredContent.result).toMatchObject({customer_context:"guest",tax_cents:0,policy:{mode:"no_separate_charge",version:1}});
   expect(auth.assertStaff).toHaveBeenCalledWith("actor",["admin","store_manager"]);
   expect(quotes.resolveCommerceQuote).toHaveBeenCalledWith(expect.anything(),request,null,undefined,{suppressOfferAlerts:true});
 });
 it("fails closed if authorization or tax-policy evidence is unavailable",async()=>{
   vi.mocked(staff.requireStaff).mockResolvedValueOnce({ok:false,code:"forbidden",error:"Denied"});
   expect((await tax.handler(request,ctx) as any).structuredContent.error.code).toBe("forbidden");
   expect(quotes.resolveCommerceQuote).not.toHaveBeenCalled();
   vi.mocked(quotes.resolveCommerceQuote).mockResolvedValueOnce({quote_version:COMMERCE_QUOTE_VERSION,tax_cents:100} as any);
   expect((await tax.handler(request,ctx) as any).structuredContent.error.code).toBe("quote_unavailable");
 });
});
