// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{}}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{}}));
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>{const b={inputValidator:()=>b,handler:(h:unknown)=>h};return b;}}));
vi.mock("@tanstack/react-start/server",()=>({setResponseHeader:vi.fn()}));
import {resolvePaymentRailSettings,railEnabled} from "@/lib/hitpay-runtime.server";
import {normalizePublicPaymentMethods} from "@/lib/payment-methods.functions";
import {DEFAULT_PAYMENT_DOMAIN_RULES} from "@/lib/hitpay-settings.types";
const rev="a".repeat(32),enabled={hitpay:true,whatsapp:true,duitnow:true},configured={hitpay:true,whatsapp:false,duitnow:false};
const runtime={authority_version:"payment-authority-v2",mode:"sandbox",revision:rev,enabled,configured,ready:configured,domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,hitpay_evidence:{source:"vault",mode:"sandbox",revision:rev},accepting_new_payments:true,accepting_domains:["store"]};
const pub={authority_version:"payment-authority-v2",accepting_new_payments:true,accepting_domains:["store"],hitpay_enabled:true,whatsapp_enabled:true,duitnow_enabled:true,hitpay_ready:true,whatsapp_ready:false,duitnow_ready:false,hitpay_ready_until:null,domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES};
const db=(data:unknown)=>({rpc:vi.fn(async()=>({data,error:null}))});
describe("R102 scoped runtime availability",()=>{
 it("opens only the verified store domain and never unlocks manual transfers or another domain",async()=>{
  const s=await resolvePaymentRailSettings({db:db(runtime),env:{}});
  expect(railEnabled(s,"store","hitpay")).toBe(true);
  expect(railEnabled(s,"memberships","hitpay")).toBe(false);
  expect(railEnabled(s,"boosts","hitpay")).toBe(false);
  expect(railEnabled(s,"flex_league","hitpay")).toBe(false);
  expect(railEnabled(s,"store","duitnow")).toBe(false);
  expect(normalizePublicPaymentMethods(pub,"store").allowed_for_domain).toEqual(["hitpay"]);
  expect(normalizePublicPaymentMethods(pub,"memberships")).toMatchObject({acceptingNewPayments:false,hitpayReady:false,allowed_for_domain:[]});
 });
 it("fails closed for invalid or contradictory domain acceptance",async()=>{
  await expect(resolvePaymentRailSettings({db:db({...runtime,accepting_domains:["unknown"]}),env:{}})).rejects.toThrow(/authority/);
  expect(normalizePublicPaymentMethods({...pub,accepting_domains:["unknown"]},"store").allowed_for_domain).toEqual([]);
  expect(normalizePublicPaymentMethods({...pub,accepting_new_payments:false},"store").allowed_for_domain).toEqual([]);
 });
});
