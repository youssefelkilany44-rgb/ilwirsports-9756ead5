// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
const h=vi.hoisted(()=>({order:null as any,rpc:vi.fn(),from:vi.fn(),sign:vi.fn(),fetch:vi.fn(),quote:vi.fn(),rail:vi.fn(),notify:vi.fn()}));
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>{const b={middleware:()=>b,inputValidator:()=>b,handler:(fn:any)=>({handler:fn})};return b;}}));
vi.mock("@tanstack/react-start/server",()=>({setResponseHeader:vi.fn(),getRequest:vi.fn()}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:h.from,rpc:h.rpc,storage:{from:()=>({createSignedUrl:h.sign})}}}));
vi.mock("@/lib/payment-rails.server",()=>({assertOrderRailAllowed:h.rail}));
vi.mock("@/lib/commerce-payment.server",()=>({requirePayableQuote:h.quote}));
vi.mock("@/lib/notify-admins.server",()=>({notifyAdmins:h.notify}));
import {submitStoreDuitNowProof,submitGuestStoreDuitNowProof} from "@/lib/orders.functions";
import {hashCommerceQuote,COMMERCE_QUOTE_VERSION} from "@/lib/commerce-quote";
const actor="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",orderId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",paymentId="cccccccc-cccc-4ccc-8ccc-cccccccccccc",guestToken="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const scan={completed_transfer:true,amount_cents:3325,currency:"MYR",receiver_name:"Fixture Merchant",txn_id:"REF123456",bank_or_app:"Fixture Bank",confidence:0.95,looks_ai_generated:false,tamper_suspected:false};
const reply=(value:unknown)=>new Response(JSON.stringify({choices:[{message:{tool_calls:[{function:{name:"report_receipt",arguments:JSON.stringify(value)}}]}}]}),{status:200});
function pathFor(guest:boolean){return (guest?orderId:actor)+"/"+orderId+"-1700000000000.png";}
function execute(guest:boolean){const target=guest?submitGuestStoreDuitNowProof:submitStoreDuitNowProof;return (target as any).handler({data:{order_id:orderId,receipt_path:pathFor(guest),expected_mode:h.order.payment_mode,payment_revision:0,...(guest?{guest_token:guestToken}:{})},context:{userId:actor}});}
beforeEach(async()=>{
 vi.resetAllMocks();vi.stubEnv("LOVABLE_API_KEY","fixture-only");vi.stubGlobal("fetch",h.fetch);
 const quote=await hashCommerceQuote({quote_version:COMMERCE_QUOTE_VERSION,grand_total_cents:3325,currency:"MYR"} as any);
 h.order={id:orderId,user_id:actor,status:"pending",total_cents:3325,currency:"MYR",commerce_quote:quote,payment_mode:"live",reservation_released:false,guest_token:guestToken,guest_expires_at:"2099-01-01T00:00:00Z"};
 h.from.mockImplementation((table:string)=>{
  const row=table==="orders"?h.order:table==="hitpay_settings"?{duitnow_account_name:"Fixture Merchant"}:table==="payments"?{id:paymentId,user_id:h.order.user_id,order_id:orderId,provider:"duitnow",provider_ref:pathFor(!h.order.user_id),amount_cents:3325,currency:"MYR",status:"pending_review",orders:{...h.order,status:"pending_review"}}:{};
  const q={select:()=>q,eq:()=>q,is:()=>q,update:()=>q,maybeSingle:async()=>({data:row,error:null}),insert:async()=>({error:null})};return q;
 });
 h.quote.mockResolvedValue(undefined);h.rail.mockResolvedValue({domain:"store"});
 h.sign.mockResolvedValue({data:{signedUrl:"https://fixture.invalid/receipt"},error:null});
 h.rpc.mockImplementation(async(name:string,p:any)=>{
  if(name==="is_store_sandbox_simulation_v1")return {data:true,error:null};
  if(name==="claim_store_manual_payment_v2"){
   const identity={actor_id:h.order.user_id??orderId,order_id:orderId};
   return {data:p.p_allow_create?{...identity,payment_id:paymentId,receipt_path:p.p_path,created:true,payment_status:"pending_review",order_status:"pending_review"}:{...identity,state:"absent"},error:null};
  }
  return {data:null,error:null};
 });
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("R114 actual server-handler receipt gate",()=>{
 it.each([false,true])("rejects unrelated content before any write, guest=%s",async guest=>{
  if(guest)h.order.user_id=null;
  h.fetch.mockResolvedValue(reply({...scan,completed_transfer:false}));
  const result=await execute(guest);
  expect(result).toMatchObject({ok:false,created:false,receipt_rejection:"not_completed_transfer"});
  expect(h.rpc.mock.calls.filter(c=>c[0]==="claim_store_manual_payment_v2").map(c=>c[1].p_allow_create)).toEqual([false,false]);
  expect(h.notify).not.toHaveBeenCalled();
 });
 it.each([false,true])("accepts a verified transfer for review, not as paid, guest=%s",async guest=>{
  if(guest)h.order.user_id=null;
  h.fetch.mockResolvedValue(reply(scan));
  const result=await execute(guest);
  expect(result).toMatchObject({ok:true,created:true,payment_status:"pending_review",order_status:"pending_review"});
  expect(h.rpc.mock.calls.filter(c=>c[0]==="claim_store_manual_payment_v2").map(c=>c[1].p_allow_create)).toEqual([false,true]);
  expect(h.fetch).toHaveBeenCalledTimes(1);
 });
 it("uses the same content gate in Sandbox and keeps notifications isolated",async()=>{
  h.order.payment_mode="sandbox";h.fetch.mockResolvedValue(reply({...scan,completed_transfer:false}));
  expect(await execute(false)).toMatchObject({ok:false,created:false});
  expect(h.rpc.mock.calls.every(c=>c[1]?.p_allow_create!==true)).toBe(true);
  expect(h.notify).not.toHaveBeenCalled();
 });
 it("fails closed when OCR is unavailable instead of accepting an unverified image",async()=>{
  h.fetch.mockResolvedValue(new Response("",{status:503}));
  expect(await execute(false)).toMatchObject({ok:false,created:false,receipt_rejection:"receipt_scan_unavailable"});
  expect(h.rpc.mock.calls.every(c=>c[1]?.p_allow_create!==true)).toBe(true);
 });
});
