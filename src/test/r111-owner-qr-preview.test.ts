import {beforeEach, describe, expect, it, vi} from "vitest";
const ORDER="11111111-1111-4111-8111-111111111111", ACTOR="22222222-2222-4222-8222-222222222222", GUEST="33333333-3333-4333-8333-333333333333";
const h=vi.hoisted(()=>({roles:["admin"],actor:"22222222-2222-4222-8222-222222222222" as string|null,mode:"sandbox",orderMode:"sandbox",verified:true,access:vi.fn(),rail:vi.fn(),reads:[] as string[]}));
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>{let validate=(x:any)=>x;const b:any={middleware:()=>b,inputValidator:(fn:any)=>{validate=fn;return b;},handler:(fn:any)=>(args:any={})=>fn({...args,data:validate(args.data)})};return b;}}));
vi.mock("@tanstack/react-start/server",()=>({getRequest:()=>null,setResponseHeader:vi.fn()}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
vi.mock("@/lib/duitnow-ocr.server",()=>({resolveOptionalRequestUserId:async()=>h.actor,assertOrderBuyerAccess:h.access}));
vi.mock("@/lib/payment-rails.server",()=>({assertOrderRailAllowed:h.rail}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{
 rpc:async()=>({data:{mode:h.mode,ready:{duitnow:true}},error:null}),
 from:(table:string)=>{h.reads.push(table);const row=()=>table==="orders"?{payment_mode:h.orderMode}:table==="hitpay_settings"?{duitnow_enabled:true,duitnow_qr_verified_at:h.verified?"2026-11-01T00:00:00Z":null,duitnow_qr_image_url:"https://merchant.invalid/blue-qr",duitnow_account_name:"Merchant"}:null;
 const q:any={select:()=>q,eq:()=>q,single:async()=>({data:row(),error:null}),maybeSingle:async()=>({data:row(),error:null}),then:(yes:any,no:any)=>Promise.resolve({data:h.roles.map(role=>({role})),error:null}).then(yes,no)};return q;}
}}));
import {getDuitnowQrPublicUrl} from "@/lib/orders.functions";
const call=(data:any={order_id:ORDER})=>(getDuitnowQrPublicUrl as any)({data});
beforeEach(()=>{h.roles=["admin"];h.actor=ACTOR;h.mode="sandbox";h.orderMode="sandbox";h.verified=true;h.access.mockReset().mockResolvedValue(undefined);h.rail.mockReset().mockResolvedValue({domain:"store"});h.reads=[];});
describe("Sandbox owner QR preview",()=>{
 it("returns the exact configured merchant image separately from the test payment QR only for the verified admin buyer",async()=>{
  expect(await call()).toEqual({url:"/sandbox-duitnow-test.svg",owner_preview_url:"https://merchant.invalid/blue-qr"});
  expect(h.access).toHaveBeenCalledWith({orderId:ORDER,callerUserId:ACTOR,guestToken:null});
 });
 it("never exposes the real destination to ordinary signed-in customers or guests in sandbox",async()=>{
  h.roles=["user"];expect(await call()).toEqual({url:"/sandbox-duitnow-test.svg"});
  expect(h.reads).not.toContain("hitpay_settings");
  h.roles=["admin"];h.reads=[];expect(await call({order_id:ORDER,guest_token:GUEST})).toEqual({url:"/sandbox-duitnow-test.svg"});
  expect(h.reads).not.toContain("user_roles");
 });
 it("omits unverified merchant preview; mode changes withhold all destinations",async()=>{
  h.verified=false;expect(await call()).toEqual({url:"/sandbox-duitnow-test.svg"});
  h.mode="live";expect(await call()).toEqual({url:null});
 });
 it("rejects a different buyer before reading any destination",async()=>{
  h.access.mockRejectedValue(new Error("forbidden"));await expect(call()).rejects.toThrow(/duitnow_qr_unavailable/);
  expect(h.reads).toEqual([]);
 });
});
