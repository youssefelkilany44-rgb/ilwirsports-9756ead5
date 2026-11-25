import { describe, expect, it } from "vitest";
import { normalizeUcpToolArgs, projectUcpToolResponse, UCP_PUBLIC_TOOLS } from "@/lib/ucp/standardize";
import { handleShopperRpc } from "@/lib/ucp/customer-mcp.server";

const rid="45aee521-83b8-41bc-87a0-c45303aa5e64";
const cartId="b39cfe1b-d2b8-4ff4-96ea-13cf7891a630";
const variantId="4af926b6-d6ec-4e52-9e68-bc6e5cb29824";
const agentMeta={"ucp-agent":{profile:"https://example.com/.well-known/ucp-agent"}, "idempotency-key":rid};

describe("Spec037 shopper-facing UCP argument mapping",()=>{
 it("advertises the HTTP-required profile on every tool and conditional mutation metadata",async()=>{
   const res:any=await handleShopperRpc({jsonrpc:"2.0",id:100,method:"tools/list"});
   for(const tool of res.result.tools){
     expect(tool.inputSchema.required).toContain("meta");
     expect(tool.inputSchema.properties.meta.required).toContain("ucp-agent");
     expect(tool.inputSchema.properties.meta.properties["ucp-agent"].required).toContain("profile");
   }
   const byName=(name:string)=>res.result.tools.find((t:any)=>t.name===name).inputSchema.properties;
   expect(byName("create_cart").meta.required).toContain("idempotency-key");
   expect(byName("update_cart").meta.required).toContain("ilwir-version");
   expect(byName("create_cart").cart.properties.line_items.items.properties.item.properties.id.format).toBe("uuid");
   expect(byName("get_cart").id.format).toBe("uuid");
   expect(byName("create_checkout").checkout.properties.cart_id.format).toBe("uuid");
 });
 it("advertises buyer-only public schemas for MCP tools/list",async()=>{
   const res:any=await handleShopperRpc({jsonrpc:"2.0",id:99,method:"tools/list"});
   expect(res.result.tools.map((t:any)=>t.name)).toEqual(UCP_PUBLIC_TOOLS.map(t=>t.name));
   expect(res.result.tools.find((t:any)=>t.name==="create_cart").inputSchema.properties.cart).toBeDefined();
   expect(res.result.tools.some((t:any)=>t.name.startsWith("admin_"))).toBe(false);
 });
 it("maps standard create_cart line_items to authoritative variant quote contract",()=>{
   const input={meta:agentMeta,cart:{line_items:[{item:{id:variantId},quantity:2}],context:{address_country:"Malaysia"}}};
   expect(normalizeUcpToolArgs("create_cart",input)).toEqual({
     client_request_id:rid,line_items:[{variant_id:variantId,quantity:2}],shipping_country:"Malaysia",
   });
 });
 it("enforces one UUID idempotency key for UCP cart creation",()=>{
   const input={meta:{"ucp-agent":agentMeta["ucp-agent"]},cart:{line_items:[{item:{id:variantId},quantity:1}]}};
   expect(()=>normalizeUcpToolArgs("create_cart",input)).toThrow();
 });
 it("uses PUT full replacement and explicit optimistic revision",()=>{
   const args={id:cartId,meta:{"ilwir-version":3,"ucp-agent":agentMeta["ucp-agent"]},
     cart:{line_items:[{item:{id:variantId},quantity:2}]}};
   expect(normalizeUcpToolArgs("update_cart",args)).toMatchObject({
     cart_id:cartId,cart_token:cartId,revision:3,
     line_items:[{variant_id:variantId,quantity:2}],
   });
 });
 it("maps standard checkout handoff without collecting any card credential",()=>{
   const input={meta:agentMeta,checkout:{cart_id:cartId}};
   expect(normalizeUcpToolArgs("create_checkout",input)).toEqual({
     checkout:{cart_id:cartId,cart_token:cartId},
   });
   const out=projectUcpToolResponse("create_checkout",{checkout:{
     id:cartId,status:"requires_escalation",quote:{currency:"MYR",grand_total_cents:2000},
     continue_url:"https://ilwirsports.app/checkout/guest?ucp_cart=...",note:"Buyer handoff",
   }}) as any;
   expect(out.status).toBe("requires_escalation");
   expect(out.totals).toEqual([{type:"total",amount:2000}]);
   expect(JSON.stringify(out)).not.toContain("card_number");
 });
 it("never gives the public tools list an admin mutation or card completion tool",()=>{
   const names=UCP_PUBLIC_TOOLS.map(t=>t.name);
   for(const forbidden of ["complete_checkout","store_refund_order","admin_insert","store_manage_promo_code","list_customers"]){
     expect(names).not.toContain(forbidden);
   }
 });
});
