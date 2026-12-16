/** Membership-only raw-body charge contract. Never authorize from redirect or setup status.
 * HitPay recurring guide: /apis/guide/recurring-billing, /apis/guide/events.
 * A documented recurrent charge can lack subscription identity; that shape MUST hold.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
export type ChargeMode = "sandbox" | "live";
export type ChargeEvidence = {
  mode: ChargeMode; subscriptionId: string; chargeId: string; reference: string | null;
  amountCents: number; currency: string; occurredAt: string | null; status: "succeeded" | "failed";
};
type Body = Record<string, unknown>;
const uuid = (v: unknown): v is string => typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const record = (x: unknown): x is Body => !!x && typeof x==="object" && !Array.isArray(x);
const present = (v: unknown) => v !== null && v !== undefined && v !== "";
/**
 * 2026-12-16: subscription identity is a structural fact, not a field name.
 * HitPay has sent it at the top level, inside `relatable`, and inside
 * `relatable.business_charge`. Walking the payload for any key ending in
 * recurring_billing_id or subscription_id finds it wherever it moves next.
 * The walk is bounded in depth and node count; a payload past the bound is
 * unclassified rather than a match, because an unbounded recursive scan over
 * untrusted provider JSON is a hang in the webhook path.
 */
const WALK_MAX_DEPTH = 6;
const WALK_MAX_NODES = 500;
function carriesSubscriptionIdentity(root: Body): boolean {
  const seen = new Set<unknown>();
  let nodes = 0;
  const walk = (node: unknown, depth: number): boolean => {
    if (depth > WALK_MAX_DEPTH) return false;
    if (nodes++ > WALK_MAX_NODES) return false;
    if (!node || typeof node !== "object") return false;
    if (seen.has(node)) return false;
    seen.add(node);
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const key = k.toLowerCase();
      if ((key.endsWith("recurring_billing_id") || key.endsWith("subscription_id")) && present(v)) return true;
      if (v && typeof v === "object" && walk(v, depth + 1)) return true;
    }
    return false;
  };
  return walk(root, 0);
}
export function isMembershipDelivery(p: Body, object: string): boolean {
  const rel = record(p.relatable) ? p.relatable : null;
  const biz = rel && record(rel.business_charge) ? rel.business_charge : null;
  return carriesSubscriptionIdentity(p) || p.channel==="recurrent" || object==="recurring_billing" ||
    [p.reference,p.reference_number,rel?.reference,rel?.reference_number,biz?.reference,biz?.reference_number].some(v=>typeof v==="string" && v.startsWith("mem_")) ||
    present(p.recurring_billing_id) || present(p.subscription_id) ||
    present(rel?.recurring_billing_id) || present(rel?.subscription_id) ||
    present(biz?.recurring_billing_id) || present(biz?.subscription_id);
}
/** Only endpoint-specific, explicitly mode-bound secrets grant membership charge authority.
 * Raw shared aliases and matching opposite-mode salts are rejected even when the general
 * webhook accepted one of them. Pass separately read un-deduplicated vault/API candidates.
 */
export function strictMembershipSignedMode(raw:string, signature:string|null, entries:readonly {mode:ChargeMode|"unknown";value:string;endpoint:boolean}[]):ChargeMode|null {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature.trim())) return null;
  const supplied=Buffer.from(signature.trim().toLowerCase(),"hex");
  const matches=entries.filter(x=>typeof x.value==="string" && x.value.length>0 &&
    timingSafeEqual(createHmac("sha256",x.value).update(raw).digest(),supplied));
  const modes=new Set(matches.map(x=>x.mode));
  if (modes.size!==1 || modes.has("unknown") || !matches.some(x=>x.endpoint)) return null;
  return matches[0].mode as ChargeMode;
}
export function majorCents(v:unknown):number|null {
  if(typeof v!=="number" && typeof v!=="string")return null;
  const s=String(v);
  if(!/^\d+(?:\.\d{1,2})?$/.test(s))return null;
  const [whole,fraction=""]=s.split(".");
  const n=Number(whole)*100+Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(n)&&n>0&&n<=2147483647?n:null;
}
export function exactProviderTime(v:unknown):string|null {
  if(typeof v!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v))return null;
  // Preserve the provider's sub-millisecond precision for the DB ordering authority.
  const n=Date.parse(v);return Number.isFinite(n)?v:null;
}
export function parseMembershipCharge(raw:unknown, mode:ChargeMode|null, object:string, topic:string):ChargeEvidence|null {
  if(!record(raw)||!mode)return null;
  // 2026-12-16: the recurring delivery carries no channel and no id. Its payload
  // is amount, currency, hmac, payment_id, recurring_billing_id, reference and
  // status - the shape the 1 November route parsed by using payment_id as the
  // charge identity. Requiring channel "recurrent" or a UUID raw.id here rejected
  // every renewal of that shape from 14 December on.
  const chargeId = uuid(raw.id)
    ? raw.id
    : (typeof raw.payment_id === "string" && raw.payment_id.trim() ? raw.payment_id.trim() : null);
  if(!chargeId)return null;
  const objectTopicOk = (s: "succeeded"|"failed") => s==="succeeded"
    ? (object==="charge"&&topic==="created")||(object==="payment_request"&&topic==="completed")
    : (object==="charge"&&topic==="failed")||(object==="payment_request"&&topic==="failed");
  // A payload with no channel carries no transport metadata to check, so the
  // terminal status is the authority; a payload that does carry a channel keeps
  // the stricter object/topic pair exactly as before.
  const succeeded=raw.status==="succeeded" && (!present(raw.channel) || objectTopicOk("succeeded"));
  const failed=raw.status==="failed" && (!present(raw.channel) || objectTopicOk("failed"));
  if(!succeeded&&!failed)return null;
  const rel = record(raw.relatable) ? raw.relatable : null;
  const biz = rel && record(rel.business_charge) ? rel.business_charge : null;
  const refs=[
    raw.reference_number,
    raw.reference,
    rel?.reference_number,
    rel?.reference,
    biz?.reference_number,
    biz?.reference,
  ].filter(present);
  if(refs.some(v=>typeof v!=="string"||!v.startsWith("mem_")||!uuid(v.slice(4)))||new Set(refs).size>1)return null;
  const explicitSubs=[
    raw.recurring_billing_id,
    raw.subscription_id,
    rel?.recurring_billing_id,
    rel?.subscription_id,
    biz?.recurring_billing_id,
    biz?.subscription_id,
  ].filter(present);
  const nestedBizSub =
    !explicitSubs.length && biz && uuid(biz.id) && biz.id !== raw.id && refs.length > 0
      ? [biz.id]
      : !explicitSubs.length && rel && uuid(rel.id) && rel.id !== raw.id && refs.length > 0
        ? [rel.id]
        : [];
  const subs=[...explicitSubs, ...nestedBizSub];
  if(!subs.length||!subs.every(uuid)||new Set(subs).size!==1||subs[0]===raw.id)return null;
  // Never confuse a payment-request ID or provider processor ID with HitPay charge id.
  // The guard keeps its job: no other identifier may claim to be the charge id.
  // When raw.id is absent, payment_id IS the charge id - the payload's own
  // per-charge value, and what the November route keyed the ledger on.
  if(present(raw.payment_request_id)&&raw.payment_request_id!==chargeId)return null;
  if(present(raw.payment_id)&&raw.payment_id!==chargeId)return null;
  if(present(raw.refunded_amount) && ![0,"0","0.0","0.00"].includes(raw.refunded_amount as any))return null;
  const currency=typeof raw.currency==="string"?raw.currency.toUpperCase():"";
  const amountCents=majorCents(raw.amount);
  // The recurring payload carries no provider timestamp. The November route
  // passed the provider time through as undefined and the ledger accepted it, so
  // absence stays absence: no receipt time is substituted for a provider date.
  const occurredAt=exactProviderTime(raw.closed_at??raw.updated_at??raw.created_at);
  if(!/^[A-Z]{3}$/.test(currency)||amountCents===null)return null;
  return {mode,subscriptionId:subs[0] as string,chargeId,reference:(refs[0] as string|undefined)??null,
    amountCents,currency,occurredAt,status:succeeded?"succeeded":"failed"};
}
export type MembershipChargeResult =
  | {state:"applied"|"duplicate";phase:"initial"|"renewal";user_id:string;tier:"plus"|"pro"|"elite";event_id:string}
  | {state:"failed_recorded"|"held";reason:string};
export async function applyBoundMembershipCharge(e:ChargeEvidence,rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>):Promise<MembershipChargeResult>{
  const {data,error}=await rpc("apply_membership_charge_v2",{p_mode:e.mode,p_subscription_id:e.subscriptionId,
    p_charge_id:e.chargeId,p_reference:e.reference,p_amount_cents:e.amountCents,p_currency:e.currency,
    p_occurred_at:e.occurredAt,p_status:e.status});
  if(error||!record(data))throw Error("membership_charge_commit_unverified");
  if(data.state==="held"||data.state==="failed_recorded"){
    if(typeof data.reason!=="string"||!/^[a-z0-9_]{1,80}$/.test(data.reason))throw Error("membership_charge_result_unverified");
    return {state:data.state,reason:data.reason};
  }
  if(!["applied","duplicate"].includes(String(data.state))||!["initial","renewal"].includes(String(data.phase))||
    !uuid(data.user_id)||!["plus","pro","elite"].includes(String(data.tier))||typeof data.event_id!=="string"||
    (data.phase==="initial"?!/^hitpay:membership-initial:[0-9a-f-]{36}$/.test(data.event_id):
      data.event_id!=="hitpay:membership-charge-v2:"+e.mode+":"+e.chargeId))throw Error("membership_charge_result_unverified");
  return data as MembershipChargeResult;
}
