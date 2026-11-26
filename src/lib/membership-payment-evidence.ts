type Row = Record<string, any>;
export type PaidTier = "plus" | "pro" | "elite";
type Mode = "sandbox" | "live";
const paidTier = (x: unknown): x is PaidTier => x === "plus" || x === "pro" || x === "elite";
const mode = (x: unknown): x is Mode => x === "sandbox" || x === "live";
const nonempty = (x: unknown): x is string => typeof x === "string" && !!x.trim();
function cents(x: unknown) {
  if (typeof x !== "string" && typeof x !== "number") return null;
  const s = String(x);
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return null;
  const [w,f=""] = s.split(".");
  const n = Number(w)*100 + Number(f.padEnd(2,"0"));
  return Number.isSafeInteger(n) ? n : null;
}
export function committedMembershipReturn(actor: string, i: Row|null, m: Row|null, e: Row|null, now=Date.now()) {
  const pending = {ok:false as const,tier:null,reason:"payment_confirmation_pending" as const};
  if (!nonempty(actor) || !i || !m || !e || [i,m,e].some(x=>x.user_id!==actor || x.provider!=="hitpay")) return pending;
  if (!paidTier(i.tier) || m.tier!==i.tier || e.tier!==i.tier || !nonempty(i.recurring_billing_id) ||
      !mode(i.payment_mode) || m.payment_mode!==i.payment_mode ||
      m.recurring_billing_id!==i.recurring_billing_id || e.provider_ref!==i.recurring_billing_id) return pending;
  if (i.status!=="completed" || !["active","cancelled"].includes(m.status) || !(Date.parse(m.period_end)>now) ||
      e.event_id!=="hitpay:membership-initial:"+i.id || !["charged","completed","succeeded"].includes(String(e.event_type).toLowerCase())) return pending;
  if (!e.payload || !nonempty(i.currency) || !Number.isSafeInteger(i.amount_cents) || i.amount_cents<=0 ||
      cents(e.payload.amount)!==i.amount_cents || String(e.payload.currency??"").toUpperCase()!==i.currency.toUpperCase()) return pending;
  return {ok:true as const,tier:i.tier};
}
export type CancelSnapshot = {id:string;user_id:string;tier:PaidTier;provider:string;recurring_billing_id:string;payment_mode:Mode;updated_at:string};
export async function cancelBoundMembership(actor:string,tier:PaidTier,deps:{
  snapshot:(actor:string,tier:PaidTier)=>Promise<CancelSnapshot|null>;
  cancelProvider:(id:string,mode:Mode)=>Promise<boolean>;
  finalize:(actor:string,row:CancelSnapshot)=>Promise<boolean>;
}) {
  if (!nonempty(actor) || !paidTier(tier)) throw new Error("membership_cancel_unverified");
  const row=await deps.snapshot(actor,tier);
  if (!row || row.user_id!==actor || row.tier!==tier || row.provider!=="hitpay" || !nonempty(row.id) ||
      !nonempty(row.recurring_billing_id) || !mode(row.payment_mode) || !Number.isFinite(Date.parse(row.updated_at)))
    throw new Error("membership_cancel_unverified");
  let ok=false;
  try {ok=await deps.cancelProvider(row.recurring_billing_id,row.payment_mode);} catch {/* unknown */}
  if(ok!==true) throw new Error("provider_cancel_failed: outcome requires confirmation");
  let committed=false;
  try {committed=await deps.finalize(actor,row);} catch {/* reconcile */}
  if(!committed) throw new Error("membership_cancel_reconciliation_required");
  return {ok:true as const,providerCancel:"ok" as const,historyPersisted:false};
}
