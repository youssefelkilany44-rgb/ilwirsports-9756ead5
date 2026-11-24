import { beforeEach, describe, expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({rows:{} as Record<string,any>,fail:"",allowed:true,reads:[] as string[],projection:""}));
vi.mock("@/lib/mcp/tools/_staff",()=>({STORE_ROLES:["admin","super_admin","store_manager"],requireStaff:async()=>state.allowed?{ok:true,userId:"actor"}:{ok:false,code:"forbidden",error:"Forbidden"}}));
vi.mock("@/lib/mcp/tools/_admin",()=>({supabaseForUser:()=>({}),jsonResult:()=>({}),errorResult:()=>({}),supabaseServiceRole:()=>({from:(table:string)=>{
 state.reads.push(table);
 const reply=()=>({data:state.fail===table?null:state.rows[table],error:state.fail===table?{message:"private database error"}:null});
 const q={select:(columns:string)=>{if(table==="orders")state.projection=columns;return q;},eq:()=>q,in:()=>q,order:()=>q,maybeSingle:async()=>reply(),then:(resolve:(value:unknown)=>unknown)=>Promise.resolve(reply()).then(resolve)};return q;
}})}));
import {storeGetOrder} from "@/lib/store-order-ops.server";
const order_id="11111111-1111-4111-8111-111111111111";
const line={id:"line",variant_id:"variant",product_title:"Kit",quantity:1,unit_price_cents:1000};
const read=()=>storeGetOrder({} as never,{order_id});
beforeEach(()=>{state.allowed=true;state.fail="";state.reads=[];state.projection="";state.rows={orders:{id:order_id,status:"paid",total_cents:1000,payment_mode:"sandbox",order_items:[line],order_entitlements:null,free_claims:[],guest_email:"private@example.com",shipping_phone:"0123456789"},product_variants:[{id:"variant",products:{title:"Kit",slug:"kit",product_kind:"physical"}}],payments:[],order_entitlements:[],product_entitlements:[],store_audit_log:[],refund_requests:[]};});
describe("Spec038 actual order-detail source binding read",()=>{
 it("shares order family with admin, keeps mode distinct and masks contact",async()=>{const r=await read();expect(r).toMatchObject({ok:true,data:{order_family:"product_order",source_entitlement_present:false,payment_mode:"sandbox"}});expect(JSON.stringify(r)).not.toContain("private@example.com");expect(JSON.stringify(r)).not.toContain("0123456789");expect(state.projection).toContain("order_entitlements(id,kind),free_claims(id)");expect(state.projection).not.toContain("*");});
 it.each([["membership","membership"],["flex_entry","flex_league"],["league_entry","team_league"],["tournament_entry","competition"]])("classifies %s from actual binding",async(kind,family)=>{Object.assign(state.rows.orders,{order_items:[],order_entitlements:{id:"e",kind}});state.rows.order_entitlements=[{id:"e",kind}];expect(await read()).toMatchObject({ok:true,data:{order_family:family,source_entitlement_present:true}});});
 it("distinguishes real free claim from unexplained zero-value order",async()=>{Object.assign(state.rows.orders,{payment_mode:"free",total_cents:0,free_claims:[{id:"claim"}]});expect(await read()).toMatchObject({ok:true,data:{order_family:"free_claim"}});state.rows.orders.free_claims=[];expect(await read()).toMatchObject({ok:true,data:{order_family:"review"}});});
 it("keeps mixed baskets visible without treating them as merchandise",async()=>{state.rows.orders.order_entitlements={id:"e",kind:"flex_entry"};state.rows.order_entitlements=[{id:"e",kind:"flex_entry"}];expect(await read()).toMatchObject({ok:true,data:{order_family:"mixed",source_entitlement_present:true}});});
 it.each(["payments","product_variants","product_entitlements","refund_requests","store_audit_log"])("fails closed on %s read failure",async table=>{state.fail=table;const r=await read();expect(r).toMatchObject({ok:false,code:"read_failed"});expect(JSON.stringify(r)).not.toContain("private database error");});
 it("refuses a null variant result without a database error",async()=>{state.rows.product_variants=null;expect(await read()).toMatchObject({ok:false,code:"read_failed"});});
 it("requires explicit agreement with an independent entitlement lookup",async()=>{state.rows.order_entitlements=[{id:"e",kind:"flex_entry"}];expect(await read()).toMatchObject({ok:false,code:"order_classification_unavailable"});state.rows.order_entitlements=[];state.fail="order_entitlements";expect(await read()).toMatchObject({ok:false,code:"order_classification_unavailable"});});
 it("does not classify missing source bindings as merchandise",async()=>{delete state.rows.orders.free_claims;expect(await read()).toMatchObject({ok:false,code:"order_classification_unavailable"});});
 it("does not access service data without staff authorization",async()=>{state.allowed=false;expect(await read()).toMatchObject({ok:false,code:"forbidden"});expect(state.reads).toEqual([]);});
});
