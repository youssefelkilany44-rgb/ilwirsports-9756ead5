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
/**
 * R172 live binding: identify OUR subscription in a provider row without ever
 * widening the checkout-URL allowlist.
 *
 * The POST echo and the reference GET can legitimately differ: a live response may
 * omit the payment link, or carry the API resource URL alongside it. The previous
 * all-or-nothing check threw that away after HitPay had already created the
 * subscription, which left the intent pending with no provider_ref and no payment
 * page. Everything that proves the row is ours is still required here: the
 * reference we generated, the exact email, amount, currency, cycle, a uuid id and
 * a live status. A link that IS present must still be a single allowed URL.
 */
export type ProviderIdentity={id:string;url:string|null;needsReview:boolean};
const PROVIDER_STATUS_OK=["pending","active","completed","scheduled"] as const;
const providerStatusOk=(v:unknown)=>typeof v==="string"&&(PROVIDER_STATUS_OK as readonly string[]).includes(v.trim().toLowerCase());

export function identifyProviderSubscription(raw:any, expected:{id:string;email:string;amount:number;currency:string;cycle:string;mode:HitpayMode}, opts:{requireReference?:boolean}={}):ProviderIdentity {
  const rawCurrency = typeof raw?.currency === "string" ? raw.currency.trim().toUpperCase() : "";
  const rawCycle = typeof raw?.cycle === "string" ? raw.cycle.trim().toLowerCase() : "";
  const referenceOk = opts.requireReference===false || raw?.reference==="mem_"+expected.id;
  if(!raw || !uuid(raw.id) || !referenceOk ||
    typeof raw.customer_email!=="string" || raw.customer_email.toLowerCase()!==expected.email.toLowerCase() ||
    parseMembershipProviderAmount(raw.amount)!==expected.amount || rawCurrency!==expected.currency.toUpperCase() ||
    rawCycle!==expected.cycle.toLowerCase() || !providerStatusOk(raw.status)) throw Error("provider_binding_unverified");
  const values=[raw.checkout_url,raw.payment_url,raw.url].filter((v:any)=>v!=null);
  if(!values.length) return {id:raw.id,url:null,needsReview:true};
  if(values.some((v:any)=>typeof v!=="string" || v!==values[0])) throw Error("checkout_url_unverified");
  const verified = isAllowedHitpayCheckoutUrl(values[0],expected.mode);
  if(!verified) throw Error("checkout_url_unverified");
  return {id:raw.id,url:verified,needsReview:false};
}

/**
 * Exactly one identity match, used only when the reference filter cannot be shown
 * to discriminate. Two candidates, or none, is a hold - never an absence.
 */
export function selectProviderCandidate(rows:any[], expected:{id:string;email:string;amount:number;currency:string;cycle:string;mode:HitpayMode}, window:{from:number;to:number}):ProviderIdentity|null {
  const list=Array.isArray(rows)?rows:[];
  const matches=list.filter((x:any)=>{
    const created=Date.parse(String(x?.created_at ?? x?.createdAt ?? ""));
    return uuid(x?.id)
      && String(x?.customer_email ?? "").toLowerCase()===expected.email.toLowerCase()
      && parseMembershipProviderAmount(x?.amount)===expected.amount
      && String(x?.currency ?? "").trim().toUpperCase()===expected.currency.toUpperCase()
      && String(x?.cycle ?? "").trim().toLowerCase()===expected.cycle.toLowerCase()
      && providerStatusOk(x?.status)
      && Number.isFinite(created) && created>=window.from && created<=window.to;
  });
  if(matches.length!==1) return null;
  return identifyProviderSubscription(matches[0],expected,{requireReference:false});
}

class ProviderHttpError extends Error {
  status: number;
  constructor(status: number, message = "provider_outcome_unverified") {
    super(message);
    this.status = status;
  }
}
async function providerRequest(mode:HitpayMode,path:string,method:"GET"|"POST",body?:unknown) {
  const startedAt=Date.now();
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
  const json=await res.json();
  // R183: a slow provider call is worth a durable row. One list read should not take
  // seconds, and when it does the create path loses its write-back window - which is
  // invisible in a console nobody can read after the fact.
  const elapsed=Date.now()-startedAt;
  if(elapsed>2000){
    try{
      const {supabaseAdmin:admin}=await import("@/integrations/supabase/client.server");
      await (admin as any).from("membership_checkout_failures").insert({
        intent_id:null,error_code:"slow_provider:"+method+":"+elapsed+"ms",provider_reference:null,payment_mode:mode,
      });
    }catch{ /* diagnostics must never change the outcome */ }
  }
  if(process.env.HITPAY_DEBUG==="true") console.info("[membership-hitpay]", JSON.stringify({ status: res.status, ok: res.ok, elapsed }));
  return json;
}

const ADOPTION_WINDOW_MS = 15*60*1000;
type Adoption = {kind:"adopted";identity:ProviderIdentity} | {kind:"absent"} | {kind:"hold";reason?:string};

/**
 * Does the reference filter actually discriminate? A reference that cannot exist
 * must return nothing. If it returns rows, the provider ignores the filter and a
 * zero-match answer for our own reference proves nothing. That is the guard
 * against a false absence: a false absence releases the fence and the next tap
 * creates a second subscription on a member's card.
 */
async function referenceFilterDiscriminates(mode:HitpayMode):Promise<boolean> {
  const probe="mem_"+(globalThis.crypto?.randomUUID?.() ?? "00000000-0000-4000-8000-000000000000");
  const response=await providerRequest(mode,"/v1/recurring-billing?reference="+encodeURIComponent(probe),"GET");
  const rows=response?.data;
  if(!Array.isArray(rows)) return false;
  return rows.length===0;
}

/**
 * Read the provider's own record for this intent and decide what is true.
 * adopted -> bind it; absent -> the provider positively has nothing, so retire the
 * intent and let the member retry at once; hold -> change nothing, the fence stays.
 */
async function adoptProviderSubscription(mode:HitpayMode, id:string, expected:{id:string;email:string;amount:number;currency:string;cycle:string;mode:HitpayMode}, startedAt:string|null):Promise<Adoption> {
  const referenceRead=await readProviderList(mode,"/v1/recurring-billing?reference="+encodeURIComponent("mem_"+id),"reference:adopt");
  const rows:any[]|null=referenceRead.ok ? referenceRead.rows : null;
  if(rows){
    const own=rows.filter((x:any)=>x?.reference==="mem_"+id);
    if(own.length===1){
      try { return {kind:"adopted",identity:identifyProviderSubscription(own[0],expected)}; } catch { return {kind:"hold"}; }
    }
    if(own.length>1) return {kind:"hold"};
    // R182: the public API ignores the reference filter, so this read is the whole list,
    // and readable means complete. No row carrying our reference is therefore proof the
    // object does not exist - the same evidence rule recovery uses. It also removes a
    // second full-list read from the failure path, which is seconds that decide whether the
    // write-back survives at all.
    return {kind:"absent"};
  }
  try {
    const list=await listMemberBlockingBillings(mode, expected.email, ["mem_"+id]);
    if(!list.ok) return {kind:"hold",reason:list.reason};
    const anchor=Date.parse(String(startedAt ?? "")) || Date.now();
    const picked=selectProviderCandidate(list.rows,expected,{from:anchor-ADOPTION_WINDOW_MS,to:anchor+ADOPTION_WINDOW_MS});
    return picked ? {kind:"adopted",identity:picked} : {kind:"hold",reason:"adopt_no_match"};
  } catch { return {kind:"hold"}; }
}
/**
 * R172b: exactly one provider subscription that belongs to this member and was
 * left unbound by an earlier failed attempt. Matched on our own reference (the
 * references we hold for the member's open intents) plus the identity checks that
 * prove the row is for this member and this plan. Never a URL-allowlist change.
 */
export type OrphanSelection = {kind:"one";identity:ProviderIdentity} | {kind:"none"} | {kind:"many"};

export function selectOrphanSubscription(rows:any[], refs:string[], expected:{id:string;email:string;amount:number;currency:string;cycle:string;mode:HitpayMode}, tier:string):OrphanSelection {
  const set=new Set(Array.isArray(refs)?refs:[]);
  const wantName=("ILWIR "+tier).trim().toLowerCase();
  const list=(Array.isArray(rows)?rows:[]).filter((x:any)=>{
    if(!isBlockingStatus(x?.status)) return false;
    const ref=typeof x?.reference==="string"?x.reference:"";
    const name=typeof x?.name==="string"?x.name.trim().toLowerCase():"";
    return set.has(ref) && name===wantName;
  });
  // "many" is ambiguous, never an absence: two of the member's own unbound
  // subscriptions for the same plan must not be read as "the provider has nothing".
  if(list.length>1) return {kind:"many"};
  if(list.length===0) return {kind:"none"};
  return {kind:"one",identity:identifyProviderSubscription(list[0],expected,{requireReference:false})};
}

/**
 * R172d: read the provider's whole recurring-billing list, or nothing.
 *
 * The bare GET returns the first page only (10 rows, links.next to page 2), so the
 * old "meta.total === data.length" test could never pass once the account held more
 * than ten billings - the read silently became null and every create path fell
 * through to a reference check that is always empty for a brand new intent. The
 * dashboard itself asks for page/perPage explicitly; we now do the same and follow
 * links.next until the last page, with a hard page cap. Anything short of a
 * complete read returns null, which every caller treats as "hold".
 */
/**
 * R173: read this member's blocking billings, or hold.
 *
 * The public API (GET /v1/recurring-billing) has exactly four query parameters -
 * customer_email, reference, business_recurring_plans_id and status - and status
 * defaults to "active". It has no page, no perPage and no links, so a whole-list
 * read can never be proven complete, and a bare read is blind to scheduled
 * billings, which is the state an orphan is actually left in.
 *
 * The guard therefore asks the question the API is built to answer: this member's
 * billings in the three states that can block a new checkout. Canceled and inactive
 * cannot block, so they are not read at all. Any unreadable answer holds, because
 * if we cannot see "scheduled" we cannot say there is no orphan.
 */
const BLOCKING_BILLING_STATUSES = ["scheduled","active","retrying"] as const;

/**
 * R176: the one rule about what a provider row means, in one place.
 *
 * A cancelled or inactive billing is not evidence of anything - not of an orphan, not
 * of the account existing, not of ambiguity - because it cannot block a checkout. Only
 * scheduled, active and retrying can. Every consumer of provider rows goes through this
 * predicate: the email reads, the reference reads, and the orphan selection itself. It
 * lives here rather than inline in each caller so the rule cannot be half-applied.
 */
function isBlockingStatus(value:unknown):boolean {
  const status=String(value ?? "").toLowerCase();
  return (BLOCKING_BILLING_STATUSES as readonly string[]).includes(status);
}

/**
 * 2026-12-15: is the provider object behind a "ready" intent still alive?
 *
 * Our own row said provider_creation_state 'ready' at 03:10:28 while HitPay had
 * already cancelled the object at 11:10:44, and the resume path re-served that
 * stored checkout_url: the buyer landed on "Your subscription has been canceled"
 * with no way to pay. The row cannot answer this question; only the provider can.
 *
 * "live"    - a blocking billing exists for this reference; the URL is usable.
 * "dead"    - the provider answered and nothing blocking exists: the link is dead.
 * "unknown" - the read failed. Treated as live by the caller, deliberately: a
 *             transient provider read must not block every sale on the site.
 */
async function providerBillingState(mode:HitpayMode, recurringId:string):Promise<"live"|"dead"|"unknown">{
  try{
    // The public API has no usable reference filter: the proven shape in this
    // file is a paged list (reconcileDeadIntents uses exactly this), so read the
    // list and match the reference here. A "reference=" query was silently
    // rejected, which is why the first version of this check never fired.
    const response=await providerRequest(mode,"/v1/recurring-billing?per_page=100","GET");
    const rows=Array.isArray(response?.data)?response.data:null;
    if(!rows)return "unknown";
    const mine=rows.filter((r:any)=>String(r?.reference??"")===recurringId||String(r?.id??"")===recurringId);
    if(!mine.length)return "dead";
    return mine.some((r:any)=>isBlockingStatus(r?.status))?"live":"dead";
  }catch{
    return "unknown";
  }
}

/**
 * 2026-12-15: the claim protects a sibling subscription it has never checked.
 *
 * A pending intent from a checkout the member opened and did not finish looks
 * exactly like a paid subscription from inside claim_membership_checkout_slot_v2:
 * it carries a recurring_billing_id and provider_creation_state "ready". So a
 * buyer who walked away from a Pro checkout is told they have an active Pro
 * subscription, offered a switch away from it, and the sibling object at the
 * provider has usually been cancelled or never paid.
 *
 * This clears the intent that owns a sibling the provider says is not live, on
 * the same proof ready() already uses (providerBillingState), so the caller can
 * claim again and mint instead of asking a question that is not true. It
 * returns true when it cleared something, which is the only case where a
 * re-claim is worth making.
 *
 * The ledger retirement below is the same shape as the sweep in the checkout
 * function: a cleared intent must not sit under a live provider-subscription
 * row, because the claim's active-subscription branch refuses on that pairing
 * for ever. If that block changes, change this one with it.
 */
async function clearDeadSiblingIntent(
  db:any,
  userId:string,
  recurringId:string,
  mode:HitpayMode,
  origin:{code:string;note:string;reason:string}={
    code:"switch_sibling_not_live_recovered",
    note:"switch_sibling_not_live: provider does not report this object live, ledger row retired before the intent was cleared",
    reason:"the claim asked this member to switch away from an object the provider does not report live",
  },
):Promise<boolean>{
  const { data:rows, error } = await db
    .from("membership_billing_intents")
    .select("id,tier,recurring_billing_id,status")
    .eq("user_id",userId)
    .eq("recurring_billing_id",recurringId)
    .in("status",["pending","failed","abandoned"]);
  if(error)throw Error("membership_switch_sibling_read_failed");
  const row=(rows??[]).find((r:any)=>uuid(r?.id));
  if(!row)return false;
  const { data:subs } = await db
    .from("membership_provider_subscriptions")
    .select("id,tier,recurring_billing_id,intent_id")
    .eq("user_id",userId)
    .eq("status","active")
    .eq("intent_id",row.id);
  for(const sub of (subs??[]) as Array<{id:string;tier:string;recurring_billing_id:string;intent_id:string}>){
    const retiredAt=new Date().toISOString();
    const { error:retireError } = await db.from("membership_provider_subscriptions").update({
      status:"cancelled",
      superseded_at:retiredAt,
      notes:origin.note,
    }).eq("id",sub.id).eq("user_id",userId).eq("status","active");
    if(retireError)throw Error("membership_provider_subscription_retire_failed");
    await db.from("membership_billing_events").insert({
      provider:"hitpay",
      event_id:"switch_sibling_retire:"+sub.id,
      event_type:"provider_absent_subscription_retired",
      provider_ref:sub.recurring_billing_id,
      user_id:userId,
      tier:sub.tier,
      payload:{
        subscription_row_id:sub.id,
        intent_id:sub.intent_id,
        proof:"provider_billing_state_not_live",
        reason:origin.reason,
        retired_at:retiredAt,
      },
      processed_at:retiredAt,
    });
  }
  const { error:clearError } = await db.from("membership_billing_intents").update({
    status:"abandoned",
    provider_creation_state:null,
    provider_ref:null,
    recurring_billing_id:null,
    checkout_url:null,
    provider_outcome_proven_absent:true,
    updated_at:new Date().toISOString(),
  }).eq("id",row.id).eq("user_id",userId);
  if(clearError)throw Error("membership_switch_sibling_clear_failed");
  await recordCheckoutFailure(db,{
    intentId:row.id,
    code:origin.code,
    reference:recurringId,
    mode,
  });
  return true;
}

type GuardRead =
  | {ok:true;rows:any[];path:string}
  | {ok:false;reason:string;path:string};

/**
 * R174: every failed read names its reason, because the reason is the only thing
 * that can be seen without server logs. The code travels back to the browser as
 * part of the hold, so a hold is self-explaining: which status was being read,
 * what came back, and whether the request even completed.
 */
function addressFingerprint(address:string):string {
  const value=String(address ?? "").trim();
  const at=value.lastIndexOf("@");
  if(at<1) return value?"invalid":"empty";
  const local=value.slice(0,at);
  const domain=value.slice(at+1).toLowerCase();
  return (local.slice(0,3)||"")+"..."+domain+"/"+value.length;
}

async function readProviderList(mode:HitpayMode, path:string, label:string):Promise<GuardRead> {
  let response:any;
  try {
    response=await providerRequest(mode,path,"GET");
  } catch (error) {
    const status=typeof (error as any)?.status==="number" ? (error as any).status : null;
    const reason=label+":http"+(status===null?"":":"+status);
    console.warn("[membership-guard] read failed", JSON.stringify({mode,label,status,path}));
    return {ok:false,reason,path};
  }
  const data=response?.data;
  const total=response?.meta?.total;
  const next=response?.links?.next ?? null;
  const readable=Array.isArray(data) && next===null && (typeof total!=="number" || total===data.length);
  if(!readable){
    const shape=JSON.stringify({
      isArray:Array.isArray(data),
      count:Array.isArray(data)?data.length:null,
      total:typeof total==="number"?total:null,
      next:next===null?null:"present",
    });
    console.warn("[membership-guard] unreadable answer", JSON.stringify({mode,label,path,shape}));
    return {ok:false,reason:label+":shape:"+shape,path};
  }
  return {ok:true,rows:data as any[],path};
}

type GuardList = {ok:true;rows:any[];emailRows:number;referenceRows:number} | {ok:false;reason:string};

/**
 * Every billing this member holds that can block a new checkout, read by the
 * parameters the public API actually has. A failure means "we could not see", which
 * every caller treats as hold - never as absence.
 *
 * The address is the member's own, passed in from the intent or the account; there
 * is no fallback to a bare list, because a bare list answers a different question
 * and would read as empty on a member who does have a scheduled billing.
 *
 * One limit worth stating plainly: an all-empty answer cannot distinguish "the
 * provider knows this address and has nothing" from "the provider has never heard of
 * this address". So the address we sent is recorded, in part, with every hold and
 * every absence - a mismatch shows up as a fingerprint that is not the address the
 * provider holds, without putting the whole address in a code.
 */
async function listMemberBlockingBillings(mode:HitpayMode, email:string, refs:string[]):Promise<GuardList> {
  const address=String(email ?? "").trim();
  if(!address || !address.includes("@")){
    console.warn("[membership-guard] no member address", JSON.stringify({mode,hasAddress:false}));
    return {ok:false,reason:"no_member_address"};
  }
  const fingerprint=addressFingerprint(address);
  const rows:any[]=[];
  const seen=new Set<string>();
  let emailRows=0;
  let referenceRows=0;
  const push=(list:any[]):number=>{
    let added=0;
    for(const row of list){
      // A cancelled row answers to its reference just like a live one, so without this
      // it would read as "the provider knows this account" forever.
      if(!isBlockingStatus(row?.status)) continue;
      const id=String(row?.id ?? "");
      if(!id){ rows.push(row); added+=1; continue; }
      if(seen.has(id)) continue;
      seen.add(id);
      rows.push(row);
      added+=1;
    }
    return added;
  };
  // R183: ONE provider call, not three plus one per reference.
  //
  // The public API ignores its own filters and answers with the whole list, so the three
  // per-status reads and the per-reference reads were the same list fetched N+3 times,
  // sequentially. On an account with ten unbound intents that is thirteen round trips
  // before the POST - the twelve to fourteen seconds measured between intent creation and
  // the provider object appearing, and the reason the write-back kept dying after the
  // provider had already acted. One read answers all of it: the same rows are filtered in
  // memory for the email and for every reference.
  const read=await readProviderList(mode,"/v1/recurring-billing?per_page=100","all@"+fingerprint);
  if(!read.ok) return {ok:false,reason:read.reason};
  const blocking=(read.rows as any[]).filter((row:any)=>isBlockingStatus(row?.status));
  const wanted=new Set((Array.isArray(refs)?refs:[]).filter((r):r is string=>Boolean(r)));
  for(const row of blocking){
    const id=String(row?.id ?? "");
    if(id&&seen.has(id)) continue;
    if(id) seen.add(id);
    rows.push(row);
    if(String(row?.customer_email ?? "").toLowerCase()===address.toLowerCase()) emailRows+=1;
    if(wanted.has(String(row?.reference ?? ""))) referenceRows+=1;
  }
  if(rows.length===0) console.warn("[membership-guard] no blocking billings", JSON.stringify({mode,address:fingerprint}));
  return {ok:true,rows,emailRows,referenceRows};
}

/** The references of this member's intents in this mode that never recorded a binding. */
async function unboundIntentReferences(db:any, userId:string, mode:HitpayMode):Promise<string[]> {
  const since=new Date(Date.now()-24*60*60*1000).toISOString();
  const {data}=await db
    .from("membership_billing_intents")
    .select("id")
    .eq("user_id",userId)
    .eq("provider","hitpay")
    .eq("payment_mode",mode)
    .is("provider_ref",null)
    .in("status",["pending","failed","abandoned"])
    .gte("created_at",since)
    .limit(50);
  return (Array.isArray(data)?data:[]).map((r:any)=>"mem_"+r.id);
}

/**
 * R178: one audit row per failed create, so a failure can be diagnosed without server
 * logs. Best effort by design - it must never change the outcome of the request.
 */
async function recordCheckoutFailure(db:any, fields:{intentId:string|null;code:string;reference:string;mode:HitpayMode}):Promise<void> {
  try {
    await db.from("membership_checkout_failures").insert({
      intent_id:fields.intentId,
      error_code:String(fields.code).slice(0,200),
      provider_reference:fields.reference,
      payment_mode:fields.mode,
    });
  } catch { /* audit must never change the outcome */ }
}

/**
 * Read before write. A complete provider list tells us whether this member already
 * owns an unbound subscription, in which case we bind that one and never POST.
 * "absent" means the provider positively has nothing for this member, so a create
 * is safe. "hold" means we could not establish either, and we create nothing.
 */
/**
 * R181: give a member a way out of the historical_intent_reconciliation guard.
 *
 * The claim refuses any live checkout while the member owns an abandoned intent that
 * carries provider state and has no cancelled subscription row. Nothing ever cleared
 * that set, so a member whose create died on a network blip was stuck on "review it in
 * Billing" for ever, with nothing in Billing to review. Only hand-run SQL could free
 * them.
 *
 * This routine runs before the claim, bounded and best-effort, and clears an intent only
 * on proof from the provider's own list:
 *   - no blocking row carries this intent's reference -> the provider holds nothing for
 *     it, so it is marked failed with provider_outcome_proven_absent and stops matching;
 *   - exactly one does -> the object is bound to the intent and made visible on the
 *     subscription ledger, so Billing shows it and the member can cancel it. The guard
 *     keeps blocking until that cancellation lands, because a live provider object must
 *     be dealt with, not hidden;
 *   - unreadable, or more than one -> nothing is changed and a failure row names why.
 * It never grants, never cancels, and never touches an intent outside this set.
 */
async function reconcileDeadIntents(db:any,userId:string,mode:HitpayMode,email:string):Promise<void>{
  try{
    // R181: the guard this clears is live-only, so the routine is too.
    if(mode!=="live")return;
    // The claim's predicate is `payment_mode='live' OR payment_mode IS NULL`. A null mode
    // is UNKNOWN, not evidence of a live object - legacy rows from before the mode column
    // existed carry it - so they belong in the set and the provider list is what settles
    // them.
    const {data:dead}=await db.from("membership_billing_intents")
      .select("id,tier,cycle,status,amount_cents,currency,provider_creation_state,provider_ref,recurring_billing_id")
      .eq("user_id",userId).eq("provider","hitpay")
      .or("payment_mode.eq.live,payment_mode.is.null")
      .in("status",["abandoned","cancelled","completed"])
      .order("created_at",{ascending:true}).limit(200);
    const candidates=(Array.isArray(dead)?dead:[]).filter((x:any)=>x?.provider_creation_state||x?.provider_ref||x?.recurring_billing_id);
    if(!candidates.length)return;
    const response=await providerRequest(mode,"/v1/recurring-billing?per_page=100","GET");
    const rows=response?.data; const next=response?.links?.next??null; const total=response?.meta?.total;
    const readable=Array.isArray(rows)&&next===null&&(typeof total!=="number"||total===rows.length);
    const failures:{intent_id:string;error_code:string;provider_reference:string;payment_mode:string}[]=[];
    const note=(id:string,code:string)=>failures.push({intent_id:id,error_code:code,provider_reference:"mem_"+id,payment_mode:mode});
    if(!readable){
      for(const c of candidates)note(c.id,"dead_intent_reconcile_unreadable");
      if(failures.length)await db.from("membership_checkout_failures").insert(failures);
      return;
    }
    // Decide every intent in memory first, then write in bulk. Per-intent round trips were
    // the cost that made a four-second budget stop after seven rows; one update over the
    // absent id set and one insert of the failure rows make the clock a backstop instead of
    // the mechanism, so a member with seventeen dead intents clears in one tap.
    const absent:string[]=[];
    const bind:{c:any;identity:{id:string;url:string|null}}[]=[];
    for(const c of candidates){
      const reference="mem_"+c.id;
      const matches=(rows as any[]).filter((x:any)=>x?.reference===reference&&isBlockingStatus(x?.status));
      if(matches.length===0){ absent.push(c.id); continue; }
      if(matches.length>1){ note(c.id,"dead_intent_multiple_matches"); continue; }
      // One object, provably ours. Binding keeps the guard closed until the member ends it,
      // which is the honest state: a live provider object must be dealt with, not hidden.
      try{
        const identity=identifyProviderSubscription(matches[0],{id:c.id,email,amount:c.amount_cents,currency:c.currency,cycle:c.cycle,mode});
        if(!identity.url){ note(c.id,"dead_intent_no_payment_link"); continue; }
        bind.push({c,identity});
      }catch{ note(c.id,"dead_intent_identity_unverified"); }
    }
    if(absent.length){
      // R181: the flag and the cleared state go in ONE statement. Setting the flag alone
      // left rows that were proven absent and still matched the claim's predicate on
      // provider_creation_state, which is the same block in a different column.
      await db.from("membership_billing_intents")
        .update({status:"failed",provider_outcome_proven_absent:true,provider_creation_state:null,updated_at:new Date().toISOString()})
        .in("id",absent).eq("user_id",userId);
      for(const id of absent)note(id,"dead_intent_proven_absent");
    }
    // Backstop, not mechanism: the decision loop above is pure comparison over the list we
    // already read, so the only remaining per-intent awaits are the binds. If those run long
    // the rest are left for the next tap and the claim still speaks about what is left.
    const bindDeadline=Date.now()+6000;
    for(const {c,identity} of bind){
      if(Date.now()>bindDeadline){ note(c.id,"dead_intent_bind_deferred"); continue; }
      try{
        const {data:bound}=await db.from("membership_provider_subscriptions")
          .select("id").eq("recurring_billing_id",identity.id).maybeSingle();
        if(!bound?.id){
          await db.from("membership_provider_subscriptions")
            .insert({user_id:userId,tier:c.tier,recurring_billing_id:identity.id,intent_id:c.id,status:"active"});
        }
        await db.from("membership_billing_intents")
          .update({provider_ref:identity.id,recurring_billing_id:identity.id,checkout_url:identity.url,updated_at:new Date().toISOString()})
          .eq("id",c.id).eq("user_id",userId);
        note(c.id,"dead_intent_bound_for_billing");
      }catch{ note(c.id,"dead_intent_bind_failed"); }
    }
    if(failures.length)await db.from("membership_checkout_failures").insert(failures);
  }catch{ /* reconciliation must never block a checkout */ }
}

async function preCreateLookup(mode:HitpayMode, expected:{id:string;email:string;amount:number;currency:string;cycle:string;mode:HitpayMode}, tier:string, refs:string[]):Promise<Adoption> {
  // R173: the only question that matters before creating is whether this member
  // already holds a billing that can block. It is answered from the member's own
  // rows, by the parameters the public API has, and an unreadable answer is a hold.
  const list=await listMemberBlockingBillings(mode, expected.email, refs);
  if(!list.ok) return {kind:"hold",reason:list.reason};
  const rows=list.rows;
  if(rows.length===0) return {kind:"absent"};
  // R175: an empty email read is not evidence of absence while we cannot tell
  // "nothing for this address" from "never heard of this address". A reference read
  // that returns rows proves the provider knows this account, so an email read that
  // then came back empty was the wrong key, and it cannot be used as an absence test.
  if(list.emailRows===0 && list.referenceRows>0) return {kind:"hold",reason:"email_key_unconfirmed"};
  let selection:OrphanSelection|null=null;
  try { selection=selectOrphanSubscription(rows,refs,expected,tier); }
  catch { return {kind:"hold",reason:"select_threw"}; }
  if(selection?.kind==="one") return {kind:"adopted",identity:selection.identity};
  if(selection?.kind==="many") return {kind:"hold",reason:"ambiguous_many"};
  return {kind:"absent"};
}

/**
 * Which code the post-POST resolve refusal should carry. A switch is asked for
 * once; after the member confirms, the same refusal means the switch is in flight.
 */
export function resolveSwitchRefusalCode(confirmSwitch:boolean|undefined, sibling:string):string {
  return (confirmSwitch===true?"switch_pending:":"switch_required:")+sibling;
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
  // R181: before the claim decides, clear or surface whatever dead intents would make it
  // refuse. Bounded, best-effort, and only on proof from the provider's own list.
  await reconcileDeadIntents(db,userId,mode,email);
  // 2026-12-15: the reconciliation guard inside claim_membership_checkout_slot_v2
  // reads the whole account, so leftovers it can only complain about have to be
  // cleared BEFORE it is asked, not after it refuses. A row marked proven_absent
  // owns nothing at the provider by definition, so clearing it here loses nothing.
  // Without this the sweep inside ready() is unreachable: the claim refuses first
  // and the request never reaches it.
  //
  // A proven-absent row owns nothing at the provider, so a provider subscription
  // row that still says the member owns that object is false, and the claim's
  // active-subscription ledger branch refuses on it forever (it demands
  // provider_creation_state='ready' on an intent we just cleared). Retire that
  // ledger row first, on the same proof, with an audit event naming the evidence.
  // If the retirement or its audit fails the request fails loudly: a cleared
  // intent under a live ledger row is the broken state we are removing.
  //
  // Two shapes qualify, and the second one is the reason this fix exists: after
  // the first pass a cleared intent is abandoned, not failed, so selecting only
  // failed rows would never retire a ledger row that points at an intent we
  // already cleared - and the claim's active-subscription branch refuses on
  // exactly that pairing for ever.
  const [failedRes, clearedRes] = await Promise.all([
    db.from("membership_billing_intents")
      .select("id")
      .eq("user_id",userId)
      .eq("status","failed")
      .eq("provider_outcome_proven_absent",true),
    db.from("membership_billing_intents")
      .select("id")
      .eq("user_id",userId)
      .eq("status","abandoned")
      .is("provider_creation_state",null)
      .is("provider_ref",null)
      .is("recurring_billing_id",null),
  ]);
  if(failedRes.error||clearedRes.error)throw Error("membership_intent_sweep_failed");
  const sweepIds=Array.from(new Set([
    ...((failedRes.data??[]) as Array<{id:string}>).map((r)=>r.id),
    ...((clearedRes.data??[]) as Array<{id:string}>).map((r)=>r.id),
  ].filter((v)=>uuid(v))));
  if(sweepIds.length>0){
    const { data: staleSubs, error: staleError } = await db
      .from("membership_provider_subscriptions")
      .select("id,tier,recurring_billing_id,intent_id")
      .eq("user_id",userId)
      .eq("status","active")
      .in("intent_id",sweepIds);
    if(staleError)throw Error("membership_intent_sweep_failed");
    for(const sub of (staleSubs??[]) as Array<{id:string;tier:string;recurring_billing_id:string;intent_id:string}>){
      const retiredAt=new Date().toISOString();
      const { error: retireError } = await db.from("membership_provider_subscriptions").update({
        status:"cancelled",
        superseded_at:retiredAt,
        notes:"provider_outcome_proven_absent: provider reported this object cancelled, ledger row retired automatically before the intent was cleared",
      }).eq("id",sub.id).eq("user_id",userId).eq("status","active");
      if(retireError)throw Error("membership_provider_subscription_retire_failed");
      const { error: auditError } = await db.from("membership_billing_events").insert({
        provider:"hitpay",
        event_id:"absent_retire:"+sub.id,
        event_type:"provider_absent_subscription_retired",
        provider_ref:sub.recurring_billing_id,
        user_id:userId,
        tier:sub.tier,
        payload:{
          subscription_row_id:sub.id,
          intent_id:sub.intent_id,
          proof:"provider_outcome_proven_absent",
          reason:"provider reported the object cancelled; ledger row retired before the intent was cleared",
          retired_at:retiredAt,
        },
        processed_at:retiredAt,
      });
      if(auditError)throw Error("membership_provider_subscription_retire_audit_failed");
    }
  }
  const { error: sweepError } = await db.from("membership_billing_intents").update({
    status:"abandoned",
    provider_creation_state:null,
    provider_ref:null,
    recurring_billing_id:null,
    checkout_url:null,
    updated_at:new Date().toISOString(),
  }).eq("user_id",userId).eq("status","failed").eq("provider_outcome_proven_absent",true);
  if(sweepError)throw Error("membership_intent_sweep_failed");
  let c=await claim();
  // 2026-12-15: before the claim is allowed to report a switch, prove the sibling
  // it is protecting is a subscription the member actually holds. A sibling the
  // provider does not report live is an unfinished checkout, not a paid plan:
  // clear the row that owns it and claim again rather than telling the buyer to
  // switch away from something that does not exist. A live sibling is untouched,
  // so a member with a real subscription still gets the switch sheet.
  if(c.ok===false&&c.reason==="switch_required"&&paidTier(c.sibling_tier)&&uuid(c.sibling_recurring_id)){
    if((await providerBillingState(mode,c.sibling_recurring_id))!=="live"){
      if(await clearDeadSiblingIntent(db,userId,c.sibling_recurring_id,mode)){
        // The claim reads the whole account, so the row just cleared has to be
        // settled the same way the top of this request settles the others, or
        // the re-claim refuses on the row we just wrote. Same function, same
        // proof, no second opinion.
        await reconcileDeadIntents(db,userId,mode,email);
        c=await claim();
      }
    }
  }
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
    // 2026-12-15: a refusal that leaves no trace is why an afternoon went into
    // guessing. Record which guard refused, with the claim's own answer, before
    // returning. An audit write failure must not change the refusal.
    try{
      await db.from("membership_billing_events").insert({
        provider:"hitpay",
        event_id:"claim_refused:"+userId+":"+knownReason+":"+Date.now(),
        event_type:"membership_claim_refused",
        user_id:userId,
        payload:{reason:knownReason,claim_state:String(c.state),claim_ok:c.ok,claim_intent_id:c.intent_id??null,mode},
        processed_at:new Date().toISOString(),
      });
    }catch(e){ console.warn("[membership] claim refusal audit failed",e); }
    throw Error(knownReason);
  }
  let id=c.intent_id;
  // R179: a create that dies BEFORE the provider POST used to leave nothing behind - no
  // provider object, no audit row, no clue. Every pre-POST refusal now writes one row with
  // the same shape as the post-POST ones, so the next 494ms call with a null URL is a row
  // instead of a mystery. It records and rethrows: nothing here may be bypassed to make a
  // create succeed, only named.
  const failPrePost=async(code:string):Promise<never>=>{
    await recordCheckoutFailure(db,{intentId:id,code:"pre_post:"+String(code).slice(0,160),reference:"mem_"+id,mode});
    throw Error(code);
  };
  const messageOf=(err:unknown):string=>err instanceof Error?err.message:String(err);
  async function load(){
    const {data:i,error:e}=await db.from("membership_billing_intents").select("id,user_id,tier,cycle,provider,amount_cents,currency,payment_mode,status,provider_creation_state,provider_creation_token,provider_creation_started_at,recurring_billing_id,provider_ref,checkout_url").eq("id",id).maybeSingle();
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
    // 2026-12-15: a ready row is not a live object. Ask the provider before
    // handing back a stored checkout_url; a cancelled object means this intent
    // can never be paid, so retire it here and refuse the dead link. The next
    // attempt then has no reusable intent and mints a fresh one.
    const live=await providerBillingState(mode,i.recurring_billing_id);
    // A stored link we could not verify is only allowed to stand while it is
    // fresh. Past that, sending the buyer to it is the cancelled-page experience
    // we are removing, so the stale branch is taken instead.
    const startedAt=i.provider_creation_started_at?Date.parse(i.provider_creation_started_at):NaN;
    const staleUnverified=live==="unknown"&&Number.isFinite(startedAt)&&Date.now()-startedAt>15*60*1000;
    if(live==="unknown"){
      await recordCheckoutFailure(db,{intentId:id,code:"provider_state_unreadable",reference:i.recurring_billing_id,mode});
    }
    if(live==="dead"||staleUnverified){
      // 2026-12-15: a cancelled provider object is not an error, it is the
      // definition of "nothing here to reuse". Clear the row and hand back a
      // sentinel so the caller can mint one fresh intent in the same request.
      //
      // Sweep the account's other proven-absent failures in the same pass. The
      // reconciliation guard reads the whole account, so clearing only the row
      // this request touched leaves a sibling behind and the re-claim refuses on
      // it. proven_absent true already means nothing is owed at the provider, so
      // clearing all of them at once costs nothing.
      const { error: sweepError } = await db.from("membership_billing_intents").update({
        status:"abandoned",
        provider_creation_state:null,
        provider_ref:null,
        recurring_billing_id:null,
        checkout_url:null,
        updated_at:new Date().toISOString(),
      }).eq("user_id",userId).eq("status","failed").eq("provider_outcome_proven_absent",true);
      if(sweepError)throw sweepError;
      await db.from("membership_billing_intents").update({
        status:"abandoned",
        provider_creation_state:null,
        provider_ref:null,
        recurring_billing_id:null,
        checkout_url:null,
        provider_outcome_proven_absent:true,
        updated_at:new Date().toISOString(),
      }).eq("id",id);
      await recordCheckoutFailure(db,{
        intentId:id,
        code:live==="dead"?"provider_object_cancelled_recovered":"provider_state_unreadable_stale_recovered",
        reference:i.recurring_billing_id,mode,
      });
      return {state:"reclaim" as const};
    }
    await allowed();
    if((await resolveHitpayCurrentMode()).mode!==mode)throw Error("membership_mode_changed");
    const url=resolveHitPayCheckoutUrl({checkout_url:i.checkout_url},mode);
    return {intent_id:id,checkout_url:url,url,recurring_billing_id:i.recurring_billing_id,provider_ref:i.recurring_billing_id,actor_id:userId,tier:data.tier,cycle:data.cycle,mode,state:"ready" as const};
  }
  if(c.state==="ready"){
    const first=await ready();
    if(first.state!=="reclaim")return first;
    // Exactly one re-claim: the stale row is cleared, so this either mints a
    // fresh intent or refuses for a reason of its own.
    const second=await claim();
    if(second.ok!==true||!uuid(second.intent_id)){
      throw Error(typeof second.reason==="string"&&second.reason?second.reason:"membership_checkout_requires_reconciliation");
    }
    id=second.intent_id;
    if(second.state==="ready"){
      const again=await ready();
      if(again.state==="reclaim")throw Error("membership_checkout_expired");
      return again;
    }
    if(second.state==="in_progress"){
      const fresh=await load();
      if(fresh.status!=="pending"||fresh.provider_creation_state!=="in_progress"||fresh.recurring_billing_id||fresh.provider_ref)throw Error("membership_intent_unverified");
      return {intent_id:id,checkout_url:null,url:null,recurring_billing_id:null,provider_ref:null,actor_id:userId,tier:data.tier,cycle:data.cycle,mode,state:"in_progress" as const};
    }
    throw Error(typeof second.reason==="string"&&second.reason?second.reason:"membership_checkout_requires_reconciliation");
  }
  if(c.state==="in_progress"){
    const i=await load();
    if(i.status!=="pending"||i.provider_creation_state!=="in_progress"||i.recurring_billing_id||i.provider_ref)throw Error("membership_intent_unverified");
    // 2026-12-18: an in_progress row is OUR state, not the provider state. A POST that timed
    // out after HitPay acted leaves a live object at the provider and this row stuck, and
    // no read ever asked, so the client single 3-second re-read could only ever throw.
    // Ask the provider once, the same way the create path does, and adopt what it finds.
    // No new object, no new charge, no copy change.
    const startedAt=i.provider_creation_started_at??null;
    const startedMs=startedAt?Date.parse(startedAt):NaN;
    // Only ask once the original POST has had time to land, so a fast re-read does not
    // race the request that is still in flight.
    const oldEnough=!Number.isFinite(startedMs)||Date.now()-startedMs>=5000;
    if(oldEnough){
      const adoption=await adoptProviderSubscription(mode,id,{id,email,amount,currency,cycle:data.cycle,mode},startedAt);
      if(adoption.kind==="adopted"){
        if(adoption.identity.url){
          return {intent_id:id,checkout_url:adoption.identity.url,url:adoption.identity.url,recurring_billing_id:adoption.identity.id,provider_ref:adoption.identity.id,actor_id:userId,tier:data.tier,cycle:data.cycle,mode,state:"ready" as const};
        }
        await db.from("membership_billing_intents")
          .update({provider_ref:adoption.identity.id,recurring_billing_id:adoption.identity.id,provider_creation_state:"ready",updated_at:new Date().toISOString()})
          .eq("id",id).eq("provider_creation_state","in_progress").is("provider_ref",null);
        throw Error("membership_payment_link_pending");
      }
    }
    return {intent_id:id,checkout_url:null,url:null,recurring_billing_id:null,provider_ref:null,actor_id:userId,tier:data.tier,cycle:data.cycle,mode,state:"in_progress" as const};
  }
  const i=await load().catch(async(err)=>{ await failPrePost(messageOf(err)); });
  if(i.status!=="pending"||i.provider_creation_state!=="in_progress"||!uuid(c.lease_token)||i.provider_creation_token!==c.lease_token||i.recurring_billing_id||i.provider_ref)await failPrePost("membership_lease_unverified");
  await allowed().catch(async(err)=>{ await failPrePost(messageOf(err)); });
  if((await resolveHitpayCurrentMode()).mode!==mode)await failPrePost("membership_mode_changed");
  const expected={id,email,amount,currency,cycle:data.cycle,mode};
  let sub:{id:string;url:string}|undefined;
  if(c.state==="create_provider"){
    const origin=appOrigin();
    // R172b: read the provider BEFORE creating anything. The reference is ours, so a
    // complete read tells us whether this member already owns an unbound subscription
    // from an earlier failed attempt. Adopt that one instead of minting another.
    const preLookup=await preCreateLookup(mode,expected,data.tier,await unboundIntentReferences(db,userId,mode));
    // R174: the hold names the read that failed, so the reason travels to the browser
    // the same way switch_required:<tier> does. The client matches on the prefix, so the
    // member still reads the same sentence and only the console gains the detail.
    if(preLookup.kind==="hold"){
      await failPrePost("membership_provider_lookup_inconclusive"+(preLookup.reason?":"+preLookup.reason:""));
    }
    if(preLookup.kind==="adopted"){
      if(preLookup.identity.url){ sub={id:preLookup.identity.id,url:preLookup.identity.url}; }
      else {
        await db.from("membership_billing_intents")
          .update({provider_ref:preLookup.identity.id,recurring_billing_id:preLookup.identity.id,provider_creation_state:"ready",updated_at:new Date().toISOString()})
          .eq("id",id).eq("provider_creation_state","in_progress").is("provider_ref",null);
        throw Error("membership_payment_link_pending");
      }
    }
    // A timed-out or malformed POST is uncertain. No second POST in this handler or on recovery.
    let response: any;
    let postError: unknown = null;
    try {
      if(!sub) response=await providerRequest(mode,"/v1/recurring-billing","POST",{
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
      postError=err;
    }
    if(response){
      try { sub=verifiedProviderSubscription(response,expected); }
      catch(err){ if(!postError) postError=err; }
    }
    if(!sub){
      // R172: HitPay may have created the subscription even when the POST echo is
      // unverifiable, or when the request timed out after the provider acted. Read the
      // provider's own record and adopt OUR subscription, so the member reaches a
      // payment page instead of leaving a dead pending row behind.
      const adoption=await adoptProviderSubscription(mode,id,expected,(i as any).provider_creation_started_at ?? null);
      if(adoption.kind==="adopted"){
        if(adoption.identity.url){ sub={id:adoption.identity.id,url:adoption.identity.url}; }
        else {
          // A real subscription with no payment link: record it, never discard it.
          // Entitlement still waits on payment, so this entitles nobody.
          await db.from("membership_billing_intents")
            .update({provider_ref:adoption.identity.id,recurring_billing_id:adoption.identity.id,provider_creation_state:"ready",updated_at:new Date().toISOString()})
            .eq("id",id).eq("provider_creation_state","in_progress").is("provider_ref",null);
          throw Error("membership_payment_link_pending");
        }
      } else if(adoption.kind==="absent"){
        await recordCheckoutFailure(db,{intentId:id,code:"provider_absent",reference:"mem_"+id,mode});
        // Proven by the provider itself: nothing exists for this intent. Retiring it
        // here means the member retries immediately instead of waiting out the block.
        await db.from("membership_billing_intents")
          .update({status:"failed",provider_outcome_proven_absent:true,updated_at:new Date().toISOString()})
          .eq("id",id).eq("provider_creation_state","in_progress").is("provider_ref",null);
        throw Error("membership_checkout_can_retry");
      } else {
        // R178: the create is the moment we lose visibility, so it writes the one row
        // that says which failure it was: the POST error, or an adoption that could not
        // settle. The reference is recorded so the object it may have made is findable.
        const code=postError
          ? "post_error:"+String((postError as any)?.message ?? postError).slice(0,160)
          : "adoption_hold:"+String((adoption as any)?.reason ?? "unknown");
        await recordCheckoutFailure(db,{intentId:id,code,reference:"mem_"+id,mode});
        if(postError) throw postError;
        throw Error("membership_provider_adoption_requires_reconciliation");
      }
    }
  }else{
    // R178: recover from the provider's own record.
    //
    // The old test required meta.total === rows.length and links.next === null. The
    // public API returns neither field, so "undefined !== rows.length" was always true
    // and this arm threw on every recovery. That is why an intent whose provider object
    // already exists - a3750da4 for mem_c3b5fb81 on 2026-12-14 - could never be
    // resolved, and every later tap met the claim's ten-minute in-progress answer.
    //
    // An answer is readable when it is an array, has no next page, and (when it states
    // a total at all) the total matches the rows. A cancelled row is not a recovery
    // target, so matches are filtered to blocking statuses.
    const reference="mem_"+id;
    const response=await providerRequest(mode,"/v1/recurring-billing?reference="+encodeURIComponent(reference),"GET");
    const rows=response?.data;
    const next=response?.links?.next ?? null;
    const total=response?.meta?.total;
    const readable=Array.isArray(rows)&&next===null&&(typeof total!=="number"||total===rows.length);
    if(!readable){
      await recordCheckoutFailure(db,{intentId:id,code:"recovery_unreadable",reference,mode});
      throw Error("membership_recovery_requires_reconciliation");
    }
    const matches=(rows as any[]).filter((x:any)=>x?.reference===reference && isBlockingStatus(x?.status));
    // R179: the other half of recover-before-abandon. The list was readable and complete,
    // and our own reference is not in it, so the provider holds nothing for this intent.
    // That is the one case where abandoning is provable, so it happens here and the member
    // can retry at once instead of sitting on an intent nothing will ever resolve.
    if(matches.length===0){
      await recordCheckoutFailure(db,{intentId:id,code:"recovery_no_match",reference,mode});
      await db.from("membership_billing_intents")
        .update({status:"failed",provider_outcome_proven_absent:true,updated_at:new Date().toISOString()})
        .eq("id",id).eq("provider_creation_state","in_progress").is("provider_ref",null);
      throw Error("membership_checkout_can_retry");
    }
    if(matches.length!==1){
      await recordCheckoutFailure(db,{intentId:id,code:"recovery_multiple_matches",reference,mode});
      throw Error("membership_recovery_requires_reconciliation");
    }
    sub=verifiedProviderSubscription(matches[0],expected);
  }
  if(!sub) throw Error("membership_provider_adoption_requires_reconciliation");
  const {data:resolved,error:re}=await db.rpc("resolve_membership_checkout_slot_v2",{p_user_id:userId,p_intent_id:id,p_token:c.lease_token,p_mode:mode,p_subscription_id:sub.id,p_checkout_url:sub.url});
  if(re||resolved?.ok!==true||resolved.state!=="ready"||resolved.intent_id!==id){
    // A plan switch is a decision the server asks for, not a failure. The resolver
    // returns switch_required with the sibling tier; pass it through in the exact
    // bare form the client's switch dialog handles, or the member is shown a generic
    // error and can never buy a different tier. Every other failure stays wrapped.
    //
    // R172d: but only ask ONCE. When the member has already confirmed, the sibling
    // was cancelled at period end and the re-claim passed - so a second refusal here,
    // after the POST, is the switch already in flight, not a new decision. Re-asking
    // at this point sent the member round a loop that ended in the pending-checkout
    // banner, because the POST had just created the subscription they were being
    // asked to decide about again.
    const sibling=resolved?.sibling_tier;
    if(resolved?.reason==="switch_required" && typeof sibling==="string" && ["plus","pro","elite"].includes(sibling)){
      // R183b (2026-12-25): the provider object is real, but it must NOT be written onto
      // the intent here. The resolver writes provider ids only together with
      // state='ready'; a pending in_progress row carrying ids can only answer
      // pending_outcome_reconciliation, which locked the member out of every checkout.
      // The provider object stays findable by its own reference (mem_<intent>) through
      // the normal recovery path, so record an audit event only and leave the row
      // invariant intact.
      try{
        await db.from("membership_billing_events").insert({
          provider:"hitpay",
          event_id:"switch_after_provider:"+sub.id,
          event_type:"membership_switch_required_after_provider",
          provider_ref:sub.id,
          user_id:userId,
          tier:data.tier,
          payload:{intent_id:id,sibling_tier:sibling,confirm_switch:data.confirm_switch===true,checkout_url_present:Boolean(sub.url)},
          processed_at:new Date().toISOString(),
        });
      }catch(e){ console.warn("[membership] switch audit failed",e); }
      throw Error(resolveSwitchRefusalCode(data.confirm_switch, sibling));
    }
    throw Error("membership_resolve_unverified:"+(resolved?.reason??re?.message??"unknown"));
  }
  return ready();
 });

/**
 * 2026-12-15: a member cannot close their own unfinished checkout.
 *
 * /membership/billing lists the row as PENDING and offers nothing that ends it, so the
 * only ways out are to finish a checkout they walked away from or to ask support. The
 * row is not decoration: while it stands, the claim treats it as a subscription the
 * member holds, which is how a cancelled provider object became a switch prompt.
 *
 * Closing is not a delete. The row stays visible as abandoned, which is the pattern
 * this screen already uses for the other failed attempts, because a checkout that did
 * not finish is something the member should still be able to see. What changes is that
 * it stops standing in front of the next purchase.
 *
 * The provider is asked first and its answer decides:
 *   live    -> refuse. The object exists and can still be paid; closing the row here
 *              would hide a live subscription rather than end it, and ending it is a
 *              cancel at the provider, which this button has no authority to do.
 *   dead    -> clear, exactly the way the switch path clears a dead sibling.
 *   unknown -> refuse. A provider read that failed is not permission to write.
 * A row with no provider object at all has nothing at the provider to check, so it
 * clears directly.
 */
export const closeMembershipCheckoutIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { intent_id: string }) => z.object({ intent_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; reason?: string }> => {
    const { userId } = context as any;
    if (!uuid(userId)) throw Error("membership_actor_unverified");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: row, error } = await db
      .from("membership_billing_intents")
      .select("id,user_id,tier,status,provider,recurring_billing_id")
      .eq("id", data.intent_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !row || row.user_id !== userId) throw Error("checkout_intent_unverified");
    if (!["pending", "failed"].includes(String(row.status))) return { ok: false, reason: "not_open" };
    if (row.provider !== "hitpay") return { ok: false, reason: "not_hitpay" };
    const { mode } = await resolveHitpayCurrentMode();
    const recurringId = uuid(row.recurring_billing_id) ? String(row.recurring_billing_id) : null;
    if (recurringId) {
      const state = await providerBillingState(mode, recurringId);
      if (state === "live") return { ok: false, reason: "checkout_live_at_provider" };
      if (state !== "dead") return { ok: false, reason: "provider_state_unreadable" };
      const cleared = await clearDeadSiblingIntent(db, userId, recurringId, mode, {
        code: "checkout_closed_by_member",
        note: "checkout_closed_by_member: the member closed an unfinished checkout and the provider does not report the object live",
        reason: "the member closed this checkout from the Billing screen",
      });
      if (!cleared) return { ok: false, reason: "not_open" };
    } else {
      const { error: clearError } = await db
        .from("membership_billing_intents")
        .update({
          status: "abandoned",
          provider_creation_state: null,
          provider_ref: null,
          checkout_url: null,
          provider_outcome_proven_absent: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id)
        .eq("user_id", userId)
        .in("status", ["pending", "failed"]);
      if (clearError) throw Error("checkout_intent_close_failed");
      await recordCheckoutFailure(db, {
        intentId: row.id,
        code: "checkout_closed_by_member",
        reference: "mem_" + row.id,
        mode,
      });
    }
    return { ok: true };
  });

/**
 * 2026-12-15: a renewal that succeeded at the provider but never reached our row.
 *
 * Entitlement resolves from our own memberships rows (effectiveTier in
 * membership-transitions.ts), so a renewal charge whose webhook was late or lost
 * leaves a paying member on free until someone notices. This asks the provider
 * only about rows already in doubt, and it may only ever move a row upward.
 *
 * THE ASYMMETRY: reconciliation can restore access, it can never remove it. Do
 * not add a downgrade branch here. Handling downgrades is a different function
 * with a different approval.
 *
 * Bounds that must survive review: at most three cycles advanced; no provider
 * call for a plainly valid row; a decline is loud and a repair is quiet.
 */
export const reconcileMemberEntitlement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{
    checked: boolean;
    results: Array<{ membership_id: string; tier: string; outcome: string }>;
  }> => {
    const { userId } = context as any;
    if (!uuid(userId)) throw Error("membership_actor_unverified");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const nowMs = Date.now();
    const { data: rows, error } = await db
      .from("memberships")
      .select("id,tier,status,period_start,period_end,provider,provider_ref,recurring_billing_id")
      .eq("user_id", userId);
    if (error) throw Error("entitlement_rows_unreadable");
    const inDoubt = ((rows ?? []) as any[]).filter((r) => {
      const end = r.period_end ? Date.parse(r.period_end) : NaN;
      if (r.status === "past_due") return true;
      if (r.status === "active") return Number.isFinite(end) && end <= nowMs;
      if (r.status === "cancelled") return Number.isFinite(end) && end <= nowMs && uuid(r.recurring_billing_id);
      return false;
    });
    if (!inDoubt.length) return { checked: true, results: [] };
    const { mode } = await resolveHitpayCurrentMode();

    const decline = async (row: any, outcome: string, detail: Record<string, unknown>) => {
      // A declined reconciliation is the only branch where a paying member stays
      // broken after we looked at them, so it is the only branch that is loud.
      console.warn("[membership] entitlement_reconcile_declined", JSON.stringify({ outcome, ...detail }));
      await db.from("membership_billing_events").insert({
        provider: "hitpay",
        event_id: "entitlement_declined:" + row.id + ":" + outcome,
        event_type: "entitlement_reconcile_declined",
        provider_ref: row.recurring_billing_id ?? row.provider_ref ?? null,
        user_id: userId,
        tier: row.tier,
        payload: { outcome, ...detail, decided_at: new Date().toISOString() },
        processed_at: new Date().toISOString(),
      });
    };

    const addCycles = (iso: string, cycle: "monthly" | "yearly", n: number): string => {
      const d = new Date(iso);
      if (cycle === "yearly") d.setUTCFullYear(d.getUTCFullYear() + n);
      else d.setUTCMonth(d.getUTCMonth() + n);
      return d.toISOString();
    };

    const results: Array<{ membership_id: string; tier: string; outcome: string }> = [];
    for (const row of inDoubt) {
      const push = (outcome: string) => results.push({ membership_id: row.id, tier: row.tier, outcome });
      if (!uuid(row.recurring_billing_id)) {
        await decline(row, "declined_no_provider_object", { period_end: row.period_end });
        push("declined_no_provider_object");
        continue;
      }
      const state = await providerBillingState(mode, String(row.recurring_billing_id));
      if (state === "dead") { push("provider_dead_no_change"); continue; }
      if (state === "unknown") { push("provider_unreadable"); continue; }

      // The provider says the subscription is live. The cycle lives on the intent
      // that created this membership; a membership we cannot date is a membership
      // we do not invent dates for.
      const { data: intents } = await db
        .from("membership_billing_intents")
        .select("id,cycle,provider_ref,tier")
        .eq("user_id", userId)
        .eq("tier", row.tier)
        .order("created_at", { ascending: false })
        .limit(10);
      const intent = ((intents ?? []) as any[]).find(
        (i) => row.provider_ref && i.provider_ref === row.provider_ref,
      );
      if (!intent || (intent.cycle !== "monthly" && intent.cycle !== "yearly")) {
        await decline(row, "declined_no_cycle", { period_end: row.period_end, provider_ref: row.provider_ref });
        push("declined_no_cycle");
        continue;
      }
      if (!row.period_start || !Number.isFinite(Date.parse(row.period_start))) {
        await decline(row, "declined_no_period_start", { period_end: row.period_end });
        push("declined_no_period_start");
        continue;
      }
      if (!row.period_end || !Number.isFinite(Date.parse(row.period_end))) {
        await decline(row, "declined_no_period_end", { period_start: row.period_start });
        push("declined_no_period_end");
        continue;
      }
      let advanced = 0;
      let next = row.period_end as string;
      while (Date.parse(next) <= nowMs && advanced < 3) {
        next = addCycles(next, intent.cycle, 1);
        advanced += 1;
      }
      if (Date.parse(next) <= nowMs) {
        await decline(row, "declined_gap_too_large", { period_end: row.period_end, cycles_tried: advanced });
        push("declined_gap_too_large");
        continue;
      }
      const { error: updateError } = await db
        .from("memberships")
        .update({ status: "active", period_end: next, updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("user_id", userId)
        .in("status", ["active", "cancelled", "past_due"]);
      if (updateError) { push("repair_write_failed"); continue; }
      await db.from("membership_billing_events").insert({
        provider: "hitpay",
        event_id: "entitlement_reconciled:" + row.id + ":" + next,
        event_type: "entitlement_reconciled_from_provider",
        provider_ref: String(row.recurring_billing_id),
        user_id: userId,
        tier: row.tier,
        payload: {
          membership_id: row.id,
          provider_status: "live",
          period_end_before: row.period_end,
          period_end_after: next,
          cycles_advanced: advanced,
          date_source: "derived_cycle_advance",
          reconciled_at: new Date().toISOString(),
        },
        processed_at: new Date().toISOString(),
      });
      push("repaired");
    }
    return { checked: true, results };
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
