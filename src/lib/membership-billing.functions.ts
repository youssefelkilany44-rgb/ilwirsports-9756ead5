/**
 * MEM-2 — Membership billing server functions.
 *
 * HitPay path now creates a TRUE RECURRING subscription via HitPay's
 * Recurring Billing API (POST /v1/recurring-billing). Previously this
 * called /v1/payment-requests, which only charges once and does NOT
 * auto-renew — that was a bug for a subscription product.
 *
 * If `membership_tiers.hitpay_plan_{monthly,yearly}_id` is set, we pass
 * `plan_id` and HitPay uses the plan's amount/cycle. If it's NULL we
 * create an ad-hoc recurring subscription by passing `cycle` + `amount`
 * + `currency` — plans are OPTIONAL.
 *
 * The webhook at `/api/public/webhooks/hitpay`:
 *  - matches the initial `reference` = `mem_<intentId>` to activate
 *  - matches subsequent renewal `charge` events by `recurring_billing_id`
 *    (stored on memberships) to extend `period_end` for another cycle
 *  - flips status to `cancelled` when HitPay sends `cancelled`/`canceled`
 *
 * Activation and renewal use the exact signed charge receipt transaction; redirects never grant access.
 *
 * Manual DuitNow path is unchanged — admin approves via
 * `approveMembershipIntent`.
 */
import { createServerFn } from "@tanstack/react-start";
import { hitpayApiBase, requireStoredHitpayMode, type HitpayMode } from "@/lib/hitpay-mode";
import { resolveHitpayCurrentMode, resolveHitpayRuntime } from "@/lib/hitpay-runtime.server";
import { parseMajorUnitsToCents } from "@/lib/provider-amount-check";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { recurringRailFor } from "@/lib/membership-recurring-rail";
import { membershipReturnPresentation } from "@/lib/membership-checkout-presentation";
import { isMembershipSandboxActorAllowed } from "@/lib/membership-sandbox-actor";
import { isAllowedHitpayCheckoutUrl } from "@/lib/hitpay-hosts";

const CYCLE = z.enum(["monthly", "yearly"]);
const PAID_TIER = z.enum(["plus", "pro", "elite"]);

function hitpayHost(mode: HitpayMode): string {
  return hitpayApiBase(mode);
}

/**
 * Redact a HitPay request/response body before it is logged.
 *
 * FR-019-16: HITPAY_DEBUG must never print a full body. Secret-bearing keys
 * (api keys, salts, tokens, card fields, the customer email) are replaced
 * with `[redacted]`; every other string is clipped so a stray secret cannot
 * ride along inside a value the key name did not advertise.
 */
const LOG_SENSITIVE_KEY = /(key|salt|token|secret|authorization|card|cvv|pan|otp|signature|email|password)/i;
export function redactHitpayBody(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 64 ? `${value.slice(0, 64)}…[${value.length}]` : value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redactHitpayBody(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = LOG_SENSITIVE_KEY.test(k) ? "[redacted]" : redactHitpayBody(v, depth + 1);
  }
  return out;
}

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";

function isResolvableAppOrigin(origin: string | null | undefined): origin is string {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname;
    // The id-preview--*.lovable.app build URL is NOT user-resolvable
    // (returns "No Lovable project found"). Never redirect there.
    if (host.startsWith("id-preview--")) return false;
    if (host === "localhost" || host === "127.0.0.1") return false;
    return true;
  } catch {
    return false;
  }
}

function appOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  if (isResolvableAppOrigin(configured)) return configured!.replace(/\/$/, "");
  try {
    const url = getRequest()?.url;
    const requestOrigin = url ? new URL(url).origin : null;
    if (isResolvableAppOrigin(requestOrigin)) return requestOrigin!;
  } catch {
    /* ignore */
  }
  return CANONICAL_APP_ORIGIN;
}

function todayInSingaporeDateString(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export const storedHitpayMode = requireStoredHitpayMode;

type PaidTier = "plus" | "pro" | "elite";
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const paidTier = (v: unknown): v is PaidTier => v === "plus" || v === "pro" || v === "elite";

function resolveHitPayCheckoutUrl(response: any, mode: HitpayMode): string {
  const values = [response?.checkout_url,response?.payment_url,response?.url].filter(v=>v!=null);
  if (!values.length || values.some(v=>typeof v!=="string" || v!==values[0])) throw Error("checkout_url_unverified");
  const verified = isAllowedHitpayCheckoutUrl(values[0], mode);
  if (!verified) throw Error("checkout_url_unverified");
  return verified;
}
function verifiedProviderSubscription(raw:any, expected:{id:string; email:string; amount:number; currency:string; cycle:string; mode:HitpayMode}) {
  const rawCurrency = typeof raw?.currency === "string" ? raw.currency.trim().toUpperCase() : "";
  const rawCycle = typeof raw?.cycle === "string" ? raw.cycle.trim().toLowerCase() : "";
  const rawStatus = typeof raw?.status === "string" ? raw.status.trim().toLowerCase() : "";
  if(!raw || !uuid(raw.id) || raw.reference!=="mem_"+expected.id ||
    typeof raw.customer_email!=="string" || raw.customer_email.toLowerCase()!==expected.email.toLowerCase() ||
    parseMembershipProviderAmount(raw.amount)!==expected.amount || rawCurrency!==expected.currency.toUpperCase() ||
    rawCycle!==expected.cycle.toLowerCase() || !["pending","active","completed","scheduled"].includes(rawStatus)) throw Error("provider_binding_unverified");
  return {id:raw.id,url:resolveHitPayCheckoutUrl(raw,expected.mode)};
}
class ProviderHttpError extends Error {
  status: number;
  constructor(status: number, message = "provider_outcome_unverified") {
    super(message);
    this.status = status;
  }
}
async function providerRequest(mode:HitpayMode,path:string,method:"GET"|"POST",body?:unknown) {
  const {apiKey}=await resolveHitpayRuntime({mode});
  // R142: Cloudflare Workers rejects fetch redirect error mode at runtime.
  // Use redirect: "manual" and explicitly fail closed on any 3xx redirect response.
  const res=await fetch(hitpayHost(mode)+path,{method,redirect:"manual",signal:AbortSignal.timeout(15000),
    headers:{"X-BUSINESS-API-KEY":apiKey,"X-Requested-With":"XMLHttpRequest","Accept":"application/json","Content-Type":"application/json"},
    ...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(res.status>=300&&res.status<400){
    console.warn("[membership-hitpay] unexpected redirect", JSON.stringify({ mode, path, method, status: res.status }));
    throw new ProviderHttpError(res.status, "provider_outcome_unverified");
  }
  if(!res.ok){
    let snippet = "";
    try {
      const txt = await res.text();
      snippet = txt.slice(0, 180).replace(/(api[_-]?key|token|secret|salt|email)[^,}\s]*/gi, "[redacted]");
    } catch { /* ignore */ }
    console.warn("[membership-hitpay] provider error", JSON.stringify({ mode, path, method, status: res.status, snippet }));
    throw new ProviderHttpError(res.status, "provider_outcome_unverified");
  }
  if(process.env.HITPAY_DEBUG==="true") console.info("[membership-hitpay]", JSON.stringify({ status: res.status, ok: res.ok }));
  return res.json();
}
export const startMembershipCheckout = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:{tier:PaidTier;cycle:"monthly"|"yearly";confirm_switch?:boolean})=>z.object({tier:PAID_TIER,cycle:CYCLE,confirm_switch:z.boolean().optional()}).parse(d))
 .handler(async ({data,context})=>{
  const {userId,claims}=context as any;
  if(!uuid(userId))throw Error("membership_actor_unverified");
  const {assertCheckoutRailAllowed}=await import("@/lib/payment-rails.server");
  const allowed=()=>assertCheckoutRailAllowed({domain:"memberships",rail:"hitpay",items:[]});
  await allowed();
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const db=supabaseAdmin as any;
  const {data:row,error}=await db.from("membership_tiers").select("price_monthly_cents,price_yearly_cents,currency,active,hitpay_plan_monthly_id,hitpay_plan_yearly_id").eq("tier",data.tier).maybeSingle();
  const amount=data.cycle==="yearly"?row?.price_yearly_cents:row?.price_monthly_cents;
  const currency=row?.currency;
  const planId=data.cycle==="yearly"?row?.hitpay_plan_yearly_id:row?.hitpay_plan_monthly_id;
  if(error||row?.active!==true||!Number.isSafeInteger(amount)||amount<=0||typeof currency!=="string"||!/^[A-Z]{3}$/.test(currency)||recurringRailFor({planId,amountCents:amount})==="none")throw Error("membership_price_unverified");
  const email=claims?.email??(await db.auth.admin.getUserById(userId)).data.user?.email;
  if(typeof email!=="string"||!email.trim())throw Error("membership_email_required");
  const {mode}=await resolveHitpayCurrentMode();
  if(!isMembershipSandboxActorAllowed(userId,mode))throw Error("membership_sandbox_actor_restricted");
  const args={p_user_id:userId,p_tier:data.tier,p_cycle:data.cycle,p_amount_cents:amount,p_currency:currency,p_mode:mode};
  async function claim(){
    const {data:c,error:e}=await db.rpc("claim_membership_checkout_slot_v2",args);
    if(e||!c||typeof c.ok!=="boolean")throw Error("membership_claim_unverified");
    return c;
  }
  let c=await claim();
  if(c.ok===false&&c.reason==="switch_required"){
    if(!paidTier(c.sibling_tier)||!uuid(c.sibling_recurring_id))throw Error("membership_switch_unverified");
    // A switch replaces a subscription the person is already paying for, so it
    // is a decision, not a side effect. The first call only reports the sibling
    // that stands in the way; the client asks, then calls again with
    // confirm_switch. Nothing is cancelled and nothing is charged on the asking
    // call, and the sibling keeps its perks until the period it was paid for.
    if(data.confirm_switch!==true)throw Error("switch_required:"+c.sibling_tier);
    const {cancelMembershipAtPeriodEnd}=await import("./membership-cancel.server");
    await cancelMembershipAtPeriodEnd(userId,c.sibling_tier,{recurringId:c.sibling_recurring_id,mode});
    c=await claim();
    // The sibling is cancelled but still live until the period ends, so the
    // resolver can refuse a second time. That is a scheduled switch, not a
    // failure, and the client says so with the date instead of a generic error.
    if(c.ok===false&&c.reason==="switch_required")throw Error("switch_pending:"+c.sibling_tier);
  }
  if(c.ok!==true||!uuid(c.intent_id)||!["ready","in_progress","create_provider","recover"].includes(c.state)){
    const knownReason=typeof c.reason==="string"&&/^(?:sandbox_test_actor_required|already_subscribed|historical_subscription_reconciliation|historical_intent_reconciliation|subscription_reconciliation_required|pending_outcome_reconciliation|price_changed|cancellation_pending)$/.test(c.reason)?c.reason:"membership_checkout_requires_reconciliation";
    throw Error(knownReason);
  }
  const id=c.intent_id;
  async function load(){
    const {data:i,error:e}=await db.from("membership_billing_intents").select("id,user_id,tier,cycle,provider,amount_cents,currency,payment_mode,status,provider_creation_state,provider_creation_token,recurring_billing_id,provider_ref,checkout_url").eq("id",id).maybeSingle();
    if(e||!i||i.id!==id||i.user_id!==userId||i.tier!==data.tier||i.cycle!==data.cycle||i.provider!=="hitpay"||i.amount_cents!==amount||i.currency!==currency||i.payment_mode!==mode||!["pending","failed"].includes(i.status))throw Error("membership_intent_unverified");
    return i;
  }
  async function ready(){
    const i=await load();
    if(i.provider_creation_state!=="ready"||!uuid(i.recurring_billing_id)||i.provider_ref!==i.recurring_billing_id)throw Error("membership_ready_unverified");
    const {data:verified,error:ve}=await db.rpc("verify_membership_checkout_ready_v2",{
      p_user_id:userId,
      p_intent_id:id,
      p_tier:data.tier,
      p_recurring_billing_id:i.recurring_billing_id,
    });
    if(ve||verified!==true)throw Error("membership_ready_unverified");
    await allowed();
    if((await resolveHitpayCurrentMode()).mode!==mode)throw Error("membership_mode_changed");
    const url=resolveHitPayCheckoutUrl({checkout_url:i.checkout_url},mode);
    return {intent_id:id,checkout_url:url,url,recurring_billing_id:i.recurring_billing_id,provider_ref:i.recurring_billing_id,actor_id:userId,tier:data.tier,cycle:data.cycle,mode,state:"ready" as const};
  }
  if(c.state==="ready")return ready();
  if(c.state==="in_progress"){
    const i=await load();
    if(i.status!=="pending"||i.provider_creation_state!=="in_progress"||i.recurring_billing_id||i.provider_ref)throw Error("membership_intent_unverified");
    return {intent_id:id,checkout_url:null,url:null,recurring_billing_id:null,provider_ref:null,actor_id:userId,tier:data.tier,cycle:data.cycle,mode,state:"in_progress" as const};
  }
  const i=await load();
  if(i.status!=="pending"||i.provider_creation_state!=="in_progress"||!uuid(c.lease_token)||i.provider_creation_token!==c.lease_token||i.recurring_billing_id||i.provider_ref)throw Error("membership_lease_unverified");
  await allowed();
  if((await resolveHitpayCurrentMode()).mode!==mode)throw Error("membership_mode_changed");
  const expected={id,email,amount,currency,cycle:data.cycle,mode};
  let sub:{id:string;url:string};
  if(c.state==="create_provider"){
    const origin=appOrigin();
    // A timed-out or malformed POST is uncertain. No second POST in this handler or on recovery.
    let response: any;
    try {
      response=await providerRequest(mode,"/v1/recurring-billing","POST",{
        name:"ILWIR "+data.tier,customer_email:email,reference:"mem_"+id,
        amount:Number((amount/100).toFixed(2)),currency,cycle:data.cycle,...(planId?{plan_id:planId}:{}),
        start_date:todayInSingaporeDateString(),payment_methods:["card"],save_card:"false",save_payment_method:"false",send_email:"false",
        redirect_url:origin+"/membership/success?intent="+id,webhook:origin+"/api/public/webhooks/hitpay"
      });
    } catch (err) {
      // R162: In BOTH sandbox and live, a definite HTTP 4xx rejection (400/401/403/404/422)
      // proves HitPay did not create a subscription — mark failed so the user is never
      // trapped in in_progress for 10 minutes -> permanent recover failure.
      if (err instanceof ProviderHttpError && [400, 401, 403, 404, 422].includes(err.status)) {
        try {
          await db
            .from("membership_billing_intents")
            .update({ status: "failed", provider_outcome_proven_absent: true, updated_at: new Date().toISOString() })
            .eq("id", id)
            .eq("provider_creation_state", "in_progress")
            .is("provider_ref", null);
        } catch { /* ignore */ }
      }
      throw err;
    }
    sub=verifiedProviderSubscription(response,expected);
  }else{
    // Only exact positive recovery from a complete response. Unknown pagination is a hold.
    const response=await providerRequest(mode,"/v1/recurring-billing?reference="+encodeURIComponent("mem_"+id),"GET");
    const rows=response?.data;
    if(!Array.isArray(rows)||response?.meta?.total!==rows.length||response?.links?.next!==null)throw Error("membership_recovery_requires_reconciliation");
    const matches=rows.filter((x:any)=>x?.reference==="mem_"+id);
    if(matches.length!==1)throw Error("membership_recovery_requires_reconciliation");
    sub=verifiedProviderSubscription(matches[0],expected);
  }
  const {data:resolved,error:re}=await db.rpc("resolve_membership_checkout_slot_v2",{p_user_id:userId,p_intent_id:id,p_token:c.lease_token,p_mode:mode,p_subscription_id:sub.id,p_checkout_url:sub.url});
  if(re||resolved?.ok!==true||resolved.state!=="ready"||resolved.intent_id!==id)throw Error("membership_resolve_unverified:"+(resolved?.reason??re?.message??"unknown"));
  return ready();
 });

export const submitMembershipDuitnowReceipt=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:{tier:PaidTier;cycle:"yearly";receipt_ref?:string})=>z.object({tier:PAID_TIER,cycle:z.literal("yearly"),receipt_ref:z.string().max(200).optional()}).parse(d))
 .handler(async ():Promise<{intent_id:string}>=>{throw Error("Memberships require HitPay. Existing manual receipts remain reviewable by staff.");});

export const approveMembershipIntent=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:{intent_id:string})=>z.object({intent_id:z.string().uuid()}).parse(d))
 .handler(async ({data,context})=>{
   const {supabase,userId}=context as any;
   const {data:admin,error}=await supabase.rpc("has_role",{_user_id:userId,_role:"admin"});
   if(error||admin!==true)throw Error("Forbidden");
   const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
   const db=supabaseAdmin as any;
   const {data:i,error:ie}=await db.from("membership_billing_intents").select("id,user_id,tier,provider").eq("id",data.intent_id).maybeSingle();
   if(ie||!i||i.id!==data.intent_id||i.provider!=="manual"||!uuid(i.user_id)||!paidTier(i.tier))throw Error("manual_receipt_unverified");
   const {data:result,error:re}=await db.rpc("approve_historical_membership_receipt_v2",{p_actor:userId,p_intent_id:data.intent_id});
   if(re||result?.ok!==true||typeof result.duplicate!=="boolean")throw Error("manual_receipt_requires_reconciliation");
   if(!result.duplicate){
     try{const {sendMembershipReceipt}=await import("@/lib/membership-emails.server");await sendMembershipReceipt({userId:i.user_id,tier:i.tier,eventId:"manual:"+i.id,isRenewal:false});}catch{console.warn("[membership] manual receipt delivery requires reconciliation");}
   }
   return {ok:true,duplicate:result.duplicate};
 });

export type MembershipReturnAmountVerdict =
  | { state: "match"; amountCents: number; currency: string }
  | { state: "absent"; detail: string }
  | { state: "mismatch"; detail: string };

function parseMembershipProviderAmount(raw: unknown): number | null {
  if (typeof raw === "string") return parseMajorUnitsToCents(raw);
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;

  // HitPay's recurring-billing API documents amount/price as major-unit JSON
  // numbers. Accept at most two decimal places without trusting a float that
  // would round a malformed value such as 29.005 into a different price.
  const scaled = raw * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-8 || !Number.isSafeInteger(rounded)) return null;
  return rounded;
}

/**
 * Fail-closed amount check for the membership checkout RETURN path.
 *
 * Historical diagnostic only. Never an activation authority. The previous return endpoint verified that the
 * subscription is active AND bound to this intent's reference. This adds the
 * missing money comparison: when the provider response carries a readable
 * amount/currency and the intent carries an expected amount, they must agree;
 * a positive mismatch refuses activation. Some valid recurring-billing
 * responses omit amount/currency, so absence is retained in the audit payload
 * but does not override an active, intent-bound provider subscription.
 *
 * A MISMATCH is payment evidence that contradicts the intent and must fail
 * closed. ABSENT means the provider supplied no comparable field; the caller
 * may proceed only after its independent provider-status/reference checks.
 *
 * Pure: same (billing, intent) → same verdict, no I/O.
 */
export function verifyMembershipReturnAmount(
  billing: Record<string, unknown> | null | undefined,
  intent: { amount_cents?: number | null; currency?: string | null },
): MembershipReturnAmountVerdict {
  const expectedCents = intent?.amount_cents ?? null;
  const expectedCurrency = (intent?.currency ?? "").trim().toUpperCase();
  if (!Number.isSafeInteger(expectedCents) || (expectedCents as number) <= 0 || !expectedCurrency) {
    return { state: "absent", detail: "intent carries no comparable total" };
  }
  const b = (billing ?? {}) as Record<string, unknown>;
  // `total_charge` is cumulative subscription history (and can be zero on a
  // newly-created billing), not the configured per-cycle price. Compare the
  // documented recurring amount first, with price as the provider's legacy
  // alias. Keep total_charge only as a legacy fallback for older response
  // shapes that omit both per-cycle fields.
  const rawAmount =
    b.amount ??
    b.price ??
    (typeof b.total_charge === "string" ? b.total_charge : null) ??
    (typeof b.charged_amount === "string" ? b.charged_amount : null);
  const rawCurrency = b.currency ?? b.plan_currency ?? null;
  const reportedCents = parseMembershipProviderAmount(rawAmount);
  const reportedCurrency =
    typeof rawCurrency === "string" ? rawCurrency.trim().toUpperCase() : "";
  if (reportedCents === null || !reportedCurrency) {
    return { state: "absent", detail: "provider response carried no comparable amount" };
  }
  if (reportedCurrency !== expectedCurrency || reportedCents !== expectedCents) {
    return {
      state: "mismatch",
      detail: `provider reported ${reportedCurrency} ${(reportedCents / 100).toFixed(2)} but the intent total is ${expectedCurrency} ${((expectedCents as number) / 100).toFixed(2)}`,
    };
  }
  return { state: "match", amountCents: reportedCents, currency: expectedCurrency };
}

export const confirmMembershipCheckoutReturn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { intent_id: string; status?: string; reference?: string }) =>
    z
      .object({
        intent_id: z.string().uuid(),
        status: z.string().max(40).optional(),
        reference: z.string().max(255).optional(),
      })
      .parse(d),
  )
  .handler(async ({data,context})=>{
    const {userId}=context as any;
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {data:r,error}=await (supabaseAdmin as any).rpc("membership_paid_return_v2",{p_user_id:userId,p_intent_id:data.intent_id});
    return membershipReturnPresentation(error ? null : r);
  });

/** Legacy diagnostic only; provider mutations require an explicit operation-bound mode. */
export async function lookupMembershipPaymentMode(recurringBillingId: string): Promise<"sandbox" | "live"> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const recorded = (raw: unknown): "sandbox" | "live" | null => {
      const m = String(raw ?? "").trim().toLowerCase();
      return m === "live" || m === "sandbox" ? m : null;
    };
    // 1. The membership row (stamped by the return page and the webhook).
    const { data: mem } = await supabaseAdmin
      .from("memberships")
      .select("payment_mode, user_id, tier")
      .eq("recurring_billing_id", recurringBillingId)
      .limit(1)
      .maybeSingle();
    const fromMembership = recorded((mem as any)?.payment_mode);
    if (fromMembership) return fromMembership;
    // 2. The intent that created this exact subscription. A webhook-only
    //    activation (customer never reached the return page) used to leave
    //    memberships.payment_mode NULL, and cancel then failed mode_unknown.
    const { data: intentRows } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("payment_mode")
      .eq("recurring_billing_id", recurringBillingId)
      .order("created_at", { ascending: false })
      .limit(1);
    const fromIntent = recorded(((intentRows ?? []) as any[])[0]?.payment_mode);
    if (fromIntent) return fromIntent;
    // 3. The provider-subscription ledger names the intent that created it.
    const { data: ledger } = await supabaseAdmin
      .from("membership_provider_subscriptions")
      .select("intent_id, user_id, tier")
      .eq("recurring_billing_id", recurringBillingId)
      .limit(1)
      .maybeSingle();
    const ledgerIntentId = (ledger as any)?.intent_id;
    if (ledgerIntentId) {
      const { data: ledgerIntent } = await supabaseAdmin
        .from("membership_billing_intents")
        .select("payment_mode")
        .eq("id", ledgerIntentId)
        .maybeSingle();
      const fromLedger = recorded((ledgerIntent as any)?.payment_mode);
      if (fromLedger) return fromLedger;
    }
    // 4. Newest intent for the same user+tier that is bound to THIS id via
    //    provider_ref (older rows stored the subscription id there).
    const userId = (mem as any)?.user_id ?? (ledger as any)?.user_id;
    const tier = (mem as any)?.tier ?? (ledger as any)?.tier;
    if (userId && tier) {
      const { data: byUser } = await supabaseAdmin
        .from("membership_billing_intents")
        .select("payment_mode")
        .eq("user_id", userId)
        .eq("tier", tier)
        .eq("provider_ref", recurringBillingId)
        .order("created_at", { ascending: false })
        .limit(1);
      const fromUser = recorded(((byUser ?? []) as any[])[0]?.payment_mode);
      if (fromUser) return fromUser;
    }
    return requireStoredHitpayMode(null);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("mode_unknown")) throw e;
    throw new Error(
      "mode_unknown: could not read this subscription's payment environment; refusing to cancel against the ambient mode.",
    );
  }
}

export async function hitpayCancelRecurring(recurringBillingId:string,storedMode?:"sandbox"|"live"|null):Promise<boolean>{
  if(!uuid(recurringBillingId))throw Error("subscription_unverified");
  const mode=requireStoredHitpayMode(storedMode??null);
  const {apiKey}=await resolveHitpayRuntime({mode});
  const res=await fetch(hitpayHost(mode)+"/v1/recurring-billing/"+encodeURIComponent(recurringBillingId),{
    method:"DELETE",redirect:"manual",signal:AbortSignal.timeout(15000),
    headers:{"X-BUSINESS-API-KEY":apiKey,"X-Requested-With":"XMLHttpRequest"}
  });
  if(res.status>=300&&res.status<400)return false;
  // 404, 202, transport failure and unknown statuses are not cancellation proof.
  if(res.status===200||res.status===204)return true;
  if(res.status!==404&&res.status!==409)return false;
  try{
    const confirmed=await providerRequest(mode,"/v1/recurring-billing/"+encodeURIComponent(recurringBillingId),"GET");
    return confirmed?.id===recurringBillingId&&["cancelled","canceled"].includes(confirmed.status);
  }catch{return false;}
}
