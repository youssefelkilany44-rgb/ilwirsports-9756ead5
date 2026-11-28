/* eslint-disable @typescript-eslint/no-explicit-any -- server boundary fixtures */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "11111111-1111-4111-8111-111111111111";
const INTENT = "22222222-2222-4222-8222-222222222222";
const SUB = "33333333-3333-4333-8333-333333333333";
const LEASE = "44444444-4444-4444-8444-444444444444";
const EMAIL = "reclaim@example.invalid";
type Mode = "live" | "sandbox";
const h = vi.hoisted(() => ({
  mode: "sandbox" as Mode,
  modes: [] as Mode[],
  intent: {} as Record<string, any>,
  ledger: null as Record<string, any> | null,
  cancellation: null as Record<string, any> | null,
  claim: {} as Record<string, any>,
  rpc: vi.fn(),
  allowed: vi.fn(),
  fetch: vi.fn(),
}));
const host = (mode: Mode) => mode === "live" ? "https://hit-pay.com" : "https://sandbox.hit-pay.com";
function query(table:string) {
  const q:any = {select:()=>q, eq:()=>q, maybeSingle:async()=>{
    if(table==="membership_tiers") return {data:{price_monthly_cents:2900,price_yearly_cents:29000,currency:"MYR",active:true,hitpay_plan_monthly_id:null,hitpay_plan_yearly_id:null},error:null};
    if(table==="membership_billing_intents") return {data:{...h.intent},error:null};
    if(table==="membership_provider_subscriptions") return {data:h.ledger,error:null};
    if(table==="membership_cancel_operations_v2") return {data:h.cancellation,error:null};
    throw Error("unexpected table: "+table);
  }};
  return q;
}
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:query,rpc:h.rpc}}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
vi.mock("@tanstack/react-start/server",()=>({getRequest:()=>null}));
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>{
  const q:any={middleware:()=>q,inputValidator:()=>q,handler:(fn:any)=>(opts:any)=>fn({data:opts.data,context:{userId:USER,claims:{email:EMAIL}}})};return q;
}}));
vi.mock("@/lib/payment-rails.server",()=>({assertCheckoutRailAllowed:h.allowed}));
vi.mock("@/lib/hitpay-runtime.server",()=>({
  resolveHitpayCurrentMode:async()=>({mode:h.modes.shift()??h.mode}),
  resolveHitpayRuntime:async({mode}:{mode:Mode})=>({mode,apiKey:mode+"-fixture-key"}),
}));
function setIntent(mode:Mode,ready=false) {
  h.intent={id:INTENT,user_id:USER,tier:"pro",cycle:"monthly",provider:"hitpay",amount_cents:2900,currency:"MYR",payment_mode:mode,status:"pending",provider_creation_state:ready?"ready":"in_progress",provider_creation_token:LEASE,recurring_billing_id:ready?SUB:null,provider_ref:ready?SUB:null,checkout_url:ready?host(mode)+"/checkout/"+SUB:null};
  h.ledger=ready?{intent_id:INTENT,user_id:USER,tier:"pro",recurring_billing_id:SUB,status:"active"}:null;
}
function response(mode:Mode) {
  return {id:SUB,reference:"mem_"+INTENT,customer_email:EMAIL,amount:"29.00",currency:"MYR",cycle:"monthly",status:"pending",checkout_url:host(mode)+"/checkout/"+SUB};
}
async function checkout() {
  const {startMembershipCheckout}=await import("@/lib/membership-billing.functions");
  return (startMembershipCheckout as any)({data:{tier:"pro",cycle:"monthly"}});
}
beforeEach(()=>{
  h.mode="sandbox";h.modes=[];h.cancellation=null;setIntent("sandbox");
  h.claim={ok:true,state:"create_provider",intent_id:INTENT,lease_token:LEASE};
  h.allowed.mockReset().mockResolvedValue(undefined);
  h.rpc.mockReset().mockImplementation(async(name:string,args:any)=>{
    if(name==="claim_membership_checkout_slot_v2")return {data:h.claim,error:null};
    if(name==="resolve_membership_checkout_slot_v2"){
      if(args.p_intent_id!==INTENT||args.p_token!==LEASE||args.p_mode!==h.intent.payment_mode||args.p_subscription_id!==SUB)throw Error("bad provider binding");
      setIntent(args.p_mode,true);
      return {data:{ok:true,state:"ready",intent_id:INTENT},error:null};
    }
    throw Error("unexpected RPC: "+name);
  });
  h.fetch.mockReset().mockImplementation(async()=>new Response(JSON.stringify(response(h.mode)),{status:200}));
  vi.stubGlobal("fetch",h.fetch);
});
afterEach(()=>vi.unstubAllGlobals());

describe("FR-019-13 membership mode continuity: v2 authority and provider lease",()=>{
  it.each(["sandbox","live"] as const)("creates only in %s with a verified lease",async(mode)=>{
    h.mode=mode;setIntent(mode);
    const result=await checkout();
    expect(result.mode).toBe(mode);expect(result.state).toBe("ready");
    expect(h.fetch).toHaveBeenCalledTimes(1);
    const [url,init]=h.fetch.mock.calls[0];
    expect(url).toBe((mode==="live"?"https://api.hit-pay.com":"https://api.sandbox.hit-pay.com")+"/v1/recurring-billing");
    expect(init.method).toBe("POST");expect(init.headers["X-BUSINESS-API-KEY"]).toBe(mode+"-fixture-key");
    expect(h.rpc.mock.calls[0][1]).toMatchObject({p_mode:mode,p_user_id:USER,p_amount_cents:2900});
  });
  it.each(["sandbox","live"] as const)("reuses the verified %s subscription without issuing a new request",async(mode)=>{
    h.mode=mode;setIntent(mode,true);h.claim={ok:true,state:"ready",intent_id:INTENT};
    const result=await checkout();expect(result.url).toBe(host(mode)+"/checkout/"+SUB);
    expect(h.fetch).not.toHaveBeenCalled();expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it.each(["ready","recover","create_provider"])("refuses an old-mode %s intent without canceling or charging it",async(state)=>{
    setIntent("live",state==="ready");h.claim={ok:true,state,intent_id:INTENT,lease_token:LEASE};
    await expect(checkout()).rejects.toThrow("membership_intent_unverified");
    expect(h.fetch).not.toHaveBeenCalled();expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it("does not create a subscription after the server switches mode",async()=>{
    h.modes=["sandbox","live"];
    await expect(checkout()).rejects.toThrow("membership_mode_changed");
    expect(h.fetch).not.toHaveBeenCalled();
  });
  it("does not reuse a ready URL after the server switches mode",async()=>{
    setIntent("sandbox",true);h.claim={ok:true,state:"ready",intent_id:INTENT};h.modes=["sandbox","live"];
    await expect(checkout()).rejects.toThrow("membership_mode_changed");
    expect(h.fetch).not.toHaveBeenCalled();
  });
  it("recovers only one exact provider subscription with a read, never a second POST",async()=>{
    h.claim.state="recover";
    h.fetch.mockResolvedValue(new Response(JSON.stringify({data:[response("sandbox")],meta:{total:1},links:{next:null}}),{status:200}));
    expect((await checkout()).state).toBe("ready");
    expect(h.fetch).toHaveBeenCalledTimes(1);expect(h.fetch.mock.calls[0][1].method).toBe("GET");
  });
  it("does not create again when provider recovery is uncertain",async()=>{
    h.claim.state="recover";
    h.fetch.mockResolvedValue(new Response(JSON.stringify({data:[],meta:{total:0},links:{next:null}}),{status:200}));
    await expect(checkout()).rejects.toThrow("membership_recovery_requires_reconciliation");
    expect(h.fetch).toHaveBeenCalledTimes(1);expect(h.fetch.mock.calls[0][1].method).toBe("GET");
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it("refuses disabled membership rail before claiming",async()=>{
    h.allowed.mockRejectedValue(Error("rail_not_allowed_for_domain"));
    await expect(checkout()).rejects.toThrow("rail_not_allowed_for_domain");
    expect(h.rpc).not.toHaveBeenCalled();expect(h.fetch).not.toHaveBeenCalled();
  });
});
