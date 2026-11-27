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
const v2={authority_version:"payment-authority-v2",mode:"sandbox",revision:rev,enabled,configured,ready:configured,domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,hitpay_evidence:{source:"vault",mode:"sandbox",revision:rev}};
const pub={authority_version:"payment-authority-v2",accepting_new_payments:true,hitpay_enabled:true,whatsapp_enabled:true,duitnow_enabled:true,hitpay_ready:true,whatsapp_ready:false,duitnow_ready:false,hitpay_ready_until:null,domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,whatsapp_number:"+60123456789",duitnow_account_number:"1234567890"};
function db(data:unknown){return {rpc:vi.fn(async()=>({data,error:null}))}}
describe("R45 actual runtime and public normalization",()=>{
 it("requires installed authority for payment rail resolution, even with local env credentials",async()=>{await expect(resolvePaymentRailSettings({db:db({hitpay_ready:true}),env:{HITPAY_SANDBOX_API_KEY:"fixture",HITPAY_SANDBOX_SALT:"fixture"}})).rejects.toThrow(/authority/);});
 it("shares explicit current authority, with no provider calls or contact leakage",async()=>{const runtime=await resolvePaymentRailSettings({db:db(v2),env:{}});const ui=normalizePublicPaymentMethods(pub);expect(ui.allowed_for_domain).toEqual(["hitpay"]);expect(["hitpay","whatsapp","duitnow"].map(r=>railEnabled(runtime,"store",r as "hitpay"))).toEqual([true,false,false]);expect(ui.whatsappNumber).toBeNull();expect(ui.duitnowAccountNumber).toBeNull();expect(normalizePublicPaymentMethods({...pub,authority_version:undefined}).allowed_for_domain).toEqual([]);});
 it("rejects expired or absent public expiry field and partial store policy",()=>{expect(normalizePublicPaymentMethods({...pub,hitpay_ready_until:undefined}).hitpayReady).toBe(false);expect(normalizePublicPaymentMethods({...pub,hitpay_ready_until:new Date(Date.now()-1000).toISOString()}).hitpayReady).toBe(false);expect(normalizePublicPaymentMethods({...pub,domain_rules:{store:{hitpay:true}}}).allowed_for_domain).toEqual([]);});
 it("requires both runtime env credentials even with valid sandbox attestation",async()=>{const hitpay_evidence={source:"env",mode:"sandbox",revision:rev,issuer:"ilwir_payment_readiness_issuer",issued_at:new Date(Date.now()-1000).toISOString(),expires_at:new Date(Date.now()+60000).toISOString()};const d=db({...v2,hitpay_evidence});expect((await resolvePaymentRailSettings({db:d,env:{}})).hitpayReady).toBe(false);expect((await resolvePaymentRailSettings({db:d,env:{HITPAY_SANDBOX_API_KEY:"fixture",HITPAY_SANDBOX_SALT:"fixture"}})).hitpayReady).toBe(true);});
});
