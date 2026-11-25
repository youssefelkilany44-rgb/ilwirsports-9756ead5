import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import priceTool, {kitPriceFingerprint,kitPricesFromInput} from "@/lib/mcp/tools/store-manage-kit-prices";
import shippingTool, {shippingPolicyFingerprint} from "@/lib/mcp/tools/store-manage-shipping-policy";
const P="fcab8016-5601-4470-92fe-851983087dfb";
const G=vi.hoisted(()=>({
  allowed:true, rpc:vi.fn(), beforeRead: null as null | ((table:string)=>void), records:{} as Record<string,any[]>,
}));
vi.mock("@/lib/mcp/tools/_staff",()=>({
  STORE_ROLES:["admin","super_admin","store_manager"],
  requireStaff:async()=> G.allowed?{ok:true,userId:"actor-1",role:"admin"}:{ok:false,code:"forbidden",error:"Staff only"},
  guardStaffError:(g:any)=>({isError:true,structuredContent:{error:{code:g.code,message:g.error}}}),
}));
vi.mock("@/lib/mcp/tools/_admin",()=>({
  jsonResult:(value:any,key?:string)=>({structuredContent:key?{[key]:value}:value}),
  errorResult:(message:string,code="tool_error")=>({isError:true,structuredContent:{error:{code,message}}}),
  supabaseServiceRole:()=>({
    rpc:(name:string,args:any)=>G.rpc(name,args),
    from:(table:string)=>{
      G.beforeRead?.(table);
      let filtered=G.records[table]??[];
      const q:any={
        select:()=>q,
        eq:(key:string,value:any)=>{filtered=filtered.filter((r:any)=>r[key]===value);return q;},
        order:(key:string,opts?:any)=>{filtered=[...filtered].sort((a:any,b:any)=>
           String(a[key]).localeCompare(String(b[key]))*(opts?.ascending===false?-1:1));return q;},
        limit:(n:number)=>{filtered=filtered.slice(0,n);return q;},
        maybeSingle:async()=>({data:filtered[0]??null,error:null}),
        then:(resolve:any,reject:any)=>Promise.resolve({data:filtered,error:null}).then(resolve,reject),
      };return q;
    },
  }),
}));
const prices={signal_jersey_cents:3500,match_kit_cents:7500,complete_player_system_cents:11000};
function seed(){
 const packages=[
   {id:"pj",code:"signal-jersey",price_cents:7900,product_id:P},
   {id:"pm",code:"match-kit",price_cents:11900,product_id:P},
   {id:"pc",code:"complete-player-system",price_cents:14900,product_id:P},
 ];
 const variants=packages.flatMap((pkg,i)=>Array.from({length:10},(_,n)=>({
   id:i+"-"+n,product_id:P,package_id:pkg.id,price_cents:[3500,7500,11000][i],
 })));
 G.records={
  products:[{id:P,price_cents:7900,is_active:true,status:"published",requires_package:true}],
  product_packages:packages,product_variants:variants,
  shipping_rates:[
   {id:"my",region:"MY",label:"Malaysia",rate_cents:1000,free_above_cents:25000,currency:"MYR"},
   {id:"sg",region:"SG",label:"Singapore",rate_cents:2200,free_above_cents:null,currency:"MYR"},
  ],
  store_audit_log:[],
 };
 G.allowed=true;G.beforeRead=null;G.rpc.mockReset().mockResolvedValue({data:{changed:true,audit_id:"audit-1"},error:null});
}
const priceArgs={product_id:P,prices,confirm:false};
const shippingArgs={action:"preview" as const,region:"MY" as const,rate_cents:0,free_above_cents:null};

beforeEach(seed);
describe("Merchant MCP tools: contract, role, and preview/confirm",()=>{
 it("fingerprints changes in actor, source snapshot and target price",()=>{
   const from={product_price:7900,packages:{"signal-jersey":7900},variants:{v1:3500}};
   const next=kitPricesFromInput(prices);
   expect(next).toEqual({"signal-jersey":3500,"match-kit":7500,"complete-player-system":11000});
   expect(kitPriceFingerprint("a",P,from,next)).toMatch(/^[a-f0-9]{64}$/);
   expect(kitPriceFingerprint("a",P,from,next)).not.toBe(kitPriceFingerprint("b",P,from,next));
   expect(shippingPolicyFingerprint("a",[],{region:"MY",rate_cents:0,free_above_cents:null})).not.toBe(
     shippingPolicyFingerprint("b",[],{region:"MY",rate_cents:0,free_above_cents:null}));
 });
 it("kit preview is read-only; confirmed call uses atomic RPC",async()=>{
   const preview:any=await (priceTool as any).handler(priceArgs,{} as any);
   const obj=preview.structuredContent.kit_prices;
   expect(obj).toMatchObject({mode:"preview",variants_covered:30,confirmation_required:true});
   expect(obj.to).toEqual({"signal-jersey":3500,"match-kit":7500,"complete-player-system":11000});
   expect(G.rpc).not.toHaveBeenCalled();
   const applied:any=await (priceTool as any).handler({...priceArgs,confirm:true,diff_hash:obj.diff_hash},{} as any);
   expect(applied.structuredContent.kit_prices.mode).toBe("applied");
   expect(G.rpc).toHaveBeenCalledWith("mcp_confirm_merch_kit_prices",expect.objectContaining({
     p_actor:"actor-1",p_product:P,p_prices:obj.to,
   }));
 });
 it("stale kit hash blocks RPC, and approval is role-scoped",async()=>{
   const bad:any=await (priceTool as any).handler({...priceArgs,confirm:true,diff_hash:"0".repeat(64)},{} as any);
   expect(bad.structuredContent.error.code).toBe("stale_preview");
   expect(G.rpc).not.toHaveBeenCalled();
   G.allowed=false;
   const denied:any=await (priceTool as any).handler(priceArgs,{} as any);
   expect(denied.structuredContent.error.code).toBe("forbidden");
 });
 it("shipping preview is read-only and lists foreign regions; confirmation is atomic",async()=>{
   const prev:any=await (shippingTool as any).handler(shippingArgs,{} as any);
   const obj=prev.structuredContent.shipping_policy;
   expect(obj.after).toEqual({...G.records.shipping_rates[0],rate_cents:0,free_above_cents:null,label:"Malaysia"});
   expect(obj.all_rates_unchanged_except).toBe("MY");
   expect(G.rpc).not.toHaveBeenCalled();
   const res:any=await (shippingTool as any).handler({...shippingArgs,action:"confirm",diff_hash:obj.diff_hash},{} as any);
   expect(res.structuredContent.shipping_policy.mode).toBe("applied");
   expect(G.rpc).toHaveBeenCalledWith("mcp_confirm_shipping_rate",expect.objectContaining({
     p_actor:"actor-1",p_expected:expect.any(Array),
   }));
 });
 it("shipping policy is stale-safe, denies unauthorized and requires complete rate inputs",async()=>{
   let fail:any=await (shippingTool as any).handler({...shippingArgs,action:"confirm",diff_hash:"1".repeat(64)},{} as any);
   expect(fail.structuredContent.error.code).toBe("stale_preview");
   G.allowed=false;
   fail=await (shippingTool as any).handler(shippingArgs,{} as any);
   expect(fail.structuredContent.error.code).toBe("forbidden");
   G.allowed=true;
   fail=await (shippingTool as any).handler({action:"preview",region:"SG"},{} as any);
   expect(fail.structuredContent.error.code).toBe("missing_rate_details");
   const listed:any=await (shippingTool as any).handler({action:"list"},{} as any);
   expect(listed.structuredContent.shipping_policy.regions).toHaveLength(2);
 });
 it("kit replay only acknowledges the identical audited price target", async()=>{
   const preview:any=await (priceTool as any).handler(priceArgs,{} as any);
   const hash=preview.structuredContent.kit_prices.diff_hash;
   G.records.store_audit_log=[{id:"a",actor:"actor-1",action:"mcp.store_manage_kit_prices",entity_id:P,
     idempotency_key:createHash("sha256").update("mcp-kit-prices:"+hash).digest("hex"),after:{prices:kitPricesFromInput(prices)}}];
   const confirm={...priceArgs,confirm:true,diff_hash:hash};
   expect((await (priceTool as any).handler(confirm,{})).structuredContent.kit_prices.mode).toBe("already_applied");
   const conflict=await (priceTool as any).handler({...confirm,prices:{...prices,match_kit_cents:7600}},{});
   expect(conflict.structuredContent.error.code).toBe("idempotency_conflict");
   G.records.store_audit_log[0].after=null;
   expect((await (priceTool as any).handler(confirm,{})).structuredContent.error.code).toBe("idempotency_conflict");
   expect(G.rpc).not.toHaveBeenCalled();
 });
 it("shipping replay binds region, amount, threshold and currency",async()=>{
   const preview:any=await (shippingTool as any).handler(shippingArgs,{});
   const hash=preview.structuredContent.shipping_policy.diff_hash;
   G.records.store_audit_log=[{id:"a",actor:"actor-1",action:"mcp.store_manage_shipping_policy",entity:"shipping_rates",
     idempotency_key:createHash("sha256").update("mcp-shipping-rate:"+hash).digest("hex"),
     after:{updated_rate:{region:"MY",currency:"MYR",rate_cents:0,free_above_cents:null}}}];
   const confirm={...shippingArgs,action:"confirm",diff_hash:hash};
   expect((await (shippingTool as any).handler(confirm,{})).structuredContent.shipping_policy.mode).toBe("already_applied");
   for(const changed of [{region:"SG"},{rate_cents:500},{free_above_cents:1000}]){
     expect((await (shippingTool as any).handler({...confirm,...changed},{})).structuredContent.error.code).toBe("idempotency_conflict");
   }
   G.records.store_audit_log[0].after.updated_rate.currency="USD";
   expect((await (shippingTool as any).handler(confirm,{})).structuredContent.error.code).toBe("idempotency_conflict");
   expect(G.rpc).not.toHaveBeenCalled();
 });
 it("kit retry resolves a committed receipt after initial audit miss",async()=>{
   const preview:any=await (priceTool as any).handler(priceArgs,{});
   const hash=preview.structuredContent.kit_prices.diff_hash;
   G.beforeRead=(table)=>{
     if(table!=="products")return;
     G.beforeRead=null;
     G.records.products[0].price_cents=3500;
     G.records.store_audit_log=[{id:"receipt",actor:"actor-1",action:"mcp.store_manage_kit_prices",entity_id:P,
       idempotency_key:createHash("sha256").update("mcp-kit-prices:"+hash).digest("hex"),after:{prices:kitPricesFromInput(prices)}}];
   };
   const result=await (priceTool as any).handler({...priceArgs,confirm:true,diff_hash:hash},{});
   expect(result.structuredContent.kit_prices.mode).toBe("already_applied");
   expect(G.rpc).not.toHaveBeenCalled();
 });
 it("shipping retry resolves a committed receipt after initial audit miss",async()=>{
   const preview:any=await (shippingTool as any).handler(shippingArgs,{});
   const hash=preview.structuredContent.shipping_policy.diff_hash;
   G.beforeRead=(table)=>{
     if(table!=="shipping_rates")return;
     G.beforeRead=null;
     G.records.shipping_rates[0].rate_cents=0;
     G.records.store_audit_log=[{id:"receipt",actor:"actor-1",action:"mcp.store_manage_shipping_policy",entity:"shipping_rates",
       idempotency_key:createHash("sha256").update("mcp-shipping-rate:"+hash).digest("hex"),
       after:{updated_rate:{region:"MY",currency:"MYR",rate_cents:0,free_above_cents:null}}}];
   };
   const result=await (shippingTool as any).handler({...shippingArgs,action:"confirm",diff_hash:hash},{});
   expect(result.structuredContent.shipping_policy.mode).toBe("already_applied");
   expect(G.rpc).not.toHaveBeenCalled();
 });
 it("safety annotations match actual capability categories",()=>{
   expect((priceTool as any).name).toBe("store_manage_kit_prices");
   expect((shippingTool as any).name).toBe("store_manage_shipping_policy");
   expect((priceTool as any).annotations?.idempotentHint).toBe(true);
   expect((shippingTool as any).annotations?.destructiveHint).toBe(false);
 });
});
