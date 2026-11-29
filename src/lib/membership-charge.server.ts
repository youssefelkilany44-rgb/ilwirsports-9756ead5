/** Membership-only raw-body charge contract. Never authorize from redirect or setup status.
 * HitPay recurring guide: /apis/guide/recurring-billing, /apis/guide/events.
 * A documented recurrent charge can lack subscription identity; that shape MUST hold.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
export type ChargeMode = "sandbox" | "live";
export type ChargeEvidence = {
  mode: ChargeMode; subscriptionId: string; chargeId: string; reference: string | null;
  amountCents: number; currency: string; occurredAt: string; status: "succeeded" | "failed";
};
type Body = Record<string, unknown>;
const uuid = (v: unknown): v is string => typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const record = (x: unknown): x is Body => !!x && typeof x==="object" && !Array.isArray(x);
const present = (v: unknown) => v !== null && v !== undefined && v !== "";
export function isMembershipDelivery(p: Body, object: string): boolean {
  const rel = record(p.relatable) ? p.relatable : null;
  const biz = rel && record(rel.business_charge) ? rel.business_charge : null;
  return p.channel==="recurrent" || object==="recurring_billing" ||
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
  if(!record(raw)||!mode||raw.channel!=="recurrent"||!uuid(raw.id))return null;
  // Object/type are transport metadata, NOT signed. Signed channel + terminal
  // charge state + distinct charge and subscription identifiers are mandatory.
  // Official guide shows both charge.created and payment_request.completed headers.
  const succeeded=raw.status==="succeeded" && ((object==="charge"&&topic==="created") ||
    (object==="payment_request"&&topic==="completed"));
  const failed=raw.status==="failed" && ((object==="charge"&&topic==="failed") ||
    (object==="payment_request"&&topic==="failed"));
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
  if(present(raw.payment_request_id)||present(raw.payment_id)&&raw.payment_id!==raw.id)return null;
  if(present(raw.refunded_amount) && ![0,"0","0.0","0.00"].includes(raw.refunded_amount as any))return null;
  const currency=typeof raw.currency==="string"?raw.currency.toUpperCase():"";
  const amountCents=majorCents(raw.amount),occurredAt=exactProviderTime(raw.closed_at??raw.updated_at??raw.created_at);
  if(!/^[A-Z]{3}$/.test(currency)||amountCents===null||!occurredAt)return null;
  return {mode,subscriptionId:subs[0] as string,chargeId:raw.id,reference:(refs[0] as string|undefined)??null,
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
