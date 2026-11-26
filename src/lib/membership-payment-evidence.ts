type Row = Record<string, any>;
export type PaidTier = "plus" | "pro" | "elite";
type Mode = "sandbox" | "live";
const paidTier = (x: unknown): x is PaidTier => x === "plus" || x === "pro" || x === "elite";
const mode = (x: unknown): x is Mode => x === "sandbox" || x === "live";
const nonempty = (x: unknown): x is string => typeof x === "string" && !!x.trim();

export function committedMembershipReturn(actor:string,i:Row|null,m:Row|null,e:Row|null,now=Date.now()){
  const pending={ok:false as const,tier:null,reason:"payment_confirmation_pending" as const};
  if(!nonempty(actor)||!i||!m||!e||i.user_id!==actor||m.user_id!==actor||e.user_id!==actor||
    i.provider!=="hitpay"||m.provider!=="hitpay"||!paidTier(i.tier)||m.tier!==i.tier||e.tier!==i.tier||
    !mode(i.payment_mode)||m.payment_mode!==i.payment_mode||e.payment_mode!==i.payment_mode||
    !nonempty(i.recurring_billing_id)||m.recurring_billing_id!==i.recurring_billing_id||
    e.subscription_id!==i.recurring_billing_id||e.intent_id!==i.id||e.phase!=="initial"||
    !nonempty(e.charge_id)||e.charge_id===e.subscription_id||!Number.isFinite(Date.parse(e.paid_at))||
    i.status!=="completed"||!["active","cancelled"].includes(m.status)||!(Date.parse(m.period_end)>now)||
    !Number.isSafeInteger(i.amount_cents)||i.amount_cents<=0||e.amount_cents!==i.amount_cents||
    e.currency!==i.currency?.toUpperCase())return pending;
  return {ok:true as const,tier:i.tier};
}
export type CancelSnapshot = {
  operation_id:string;intent_id:string;user_id:string;tier:PaidTier;provider:"hitpay";
  recurring_billing_id:string;payment_mode:Mode;state:"pending"|"confirmed";
};
export async function cancelBoundMembership(actor:string,tier:PaidTier,deps:{
  snapshot:(actor:string,tier:PaidTier)=>Promise<CancelSnapshot|null>;
  cancelProvider:(id:string,mode:Mode)=>Promise<boolean>;
  finalize:(actor:string,row:CancelSnapshot)=>Promise<boolean>;
},expected?:{recurringId?:string;mode?:Mode}) {
  if (!nonempty(actor)||!paidTier(tier))throw Error("membership_cancel_unverified");
  const row=await deps.snapshot(actor,tier);
  if(!row||row.user_id!==actor||row.tier!==tier||row.provider!=="hitpay"||
    !nonempty(row.operation_id)||!nonempty(row.intent_id)||!nonempty(row.recurring_billing_id)||!mode(row.payment_mode)||
    !["pending","confirmed"].includes(row.state)||(expected?.recurringId&&expected.recurringId!==row.recurring_billing_id)||
    (expected?.mode&&expected.mode!==row.payment_mode))throw Error("membership_cancel_unverified");
  if(row.state==="confirmed")return {ok:true as const,providerCancel:"ok" as const,historyPersisted:true};
  let ok=false;
  try{ok=await deps.cancelProvider(row.recurring_billing_id,row.payment_mode);}catch{throw Error("provider_cancel_failed: outcome requires confirmation");}
  if(ok!==true)throw Error("provider_cancel_failed: outcome requires confirmation");
  let committed=false;
  try{committed=await deps.finalize(actor,row);}catch{throw Error("membership_cancel_reconciliation_required");}
  if(committed!==true)throw Error("membership_cancel_reconciliation_required");
  return {ok:true as const,providerCancel:"ok" as const,historyPersisted:true};
}
