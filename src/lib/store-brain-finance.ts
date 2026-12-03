import { z } from "zod";
import { orderReadTimestampMicros, isOrderReadTimestamp } from "@/lib/store/order-read-timestamp";
import { reconcileStoreMerchandiseSnapshot, type VerifiedMoneyRow } from "@/lib/store-sales-snapshot-reconcile";
import { HITPAY_CHECKOUT_CURRENCIES } from "@/lib/store-currencies";

export const brainFinanceInput = z.object({weeks_ago:z.number().int().min(0).max(3).default(0)}).strict();
const timestamp=z.string().max(40).refine(isOrderReadTimestamp);
const cents=z.number().int().safe().nonnegative();
const weekWindow=z.object({
  start:timestamp,end:timestamp,previousStart:timestamp,previousEnd:timestamp,
  timezone:z.literal("Asia/Kuala_Lumpur")
}).strict();
const totals=z.object({orders:cents,gross_cents:cents,confirmed_refunds_cents:cents,net_cents:cents}).strict();
export const brainFinanceSchema=z.object({
  state:z.enum(["reconciled","empty"]),
  window:weekWindow,statement_at:timestamp,
  rows:z.array(z.object({currency:z.enum(HITPAY_CHECKOUT_CURRENCIES as [string, ...string[]]),current:totals,previous:totals,
    net_delta_ratio:z.number().finite().nullable(),gross_aov_cents:cents.nullable()}).strict()),
  source_order_count:cents,
  excluded:z.object({sandbox:cents,free:cents,mixed:cents,entitlement:cents,unclassified:cents,unpaid:cents}).strict(),
  money_basis:z.literal("captured_payment_ledger_confirmed_refunds_not_bank_payout"),
  period_basis:z.literal("order_created_at_comparable_myt_weeks_current_ledger_snapshot"),
  profit_cents:z.null(),repeat_account_buyers:z.null(),
  unavailable_metrics_reason:z.literal("historical_costs_and_account_identity_not_attested_by_v1"),
}).strict();
export type BrainFinanceReport=z.infer<typeof brainFinanceSchema>;
type WeekWindow=z.infer<typeof weekWindow>;

/** Current MYT calendar week and equal elapsed duration in prior week.
 * Historical selected weeks are complete weeks. No UTC/week or timestamp rounding.
 */
export function malaysiaWeekWindows(weeksAgo:number,now=new Date()):WeekWindow{
  const {weeks_ago}=brainFinanceInput.parse({weeks_ago:weeksAgo});
  const day=86400000,shift=8*3600000;
  if(!Number.isFinite(now.getTime()))throw new Error("invalid reporting clock");
  const local=new Date(now.getTime()+shift);
  const start=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate())
    -((local.getUTCDay()+6)%7)*day-weeks_ago*7*day-shift;
  const end=weeks_ago===0?now.getTime():start+7*day;
  return {start:new Date(start).toISOString(),end:new Date(end).toISOString(),
    previousStart:new Date(start-7*day).toISOString(),previousEnd:new Date(start-7*day+end-start).toISOString(),
    timezone:"Asia/Kuala_Lumpur"};
}

const emptyTotals=()=>({orders:0,gross_cents:0,confirmed_refunds_cents:0,net_cents:0});
function sum(rows:VerifiedMoneyRow[]){
  const t=emptyTotals();
  for(const row of rows){
    t.orders++;t.gross_cents+=row.gross_cents;t.confirmed_refunds_cents+=row.refund_cents;t.net_cents+=row.net_revenue_cents;
  }
  return totals.parse(t);
}
const micros=(s:unknown)=>{const n=orderReadTimestampMicros(s);if(n===null)throw Error("invalid_snapshot_timestamp");return n};
export function projectStoreBrainFinance(raw:unknown,window:WeekWindow):BrainFinanceReport{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("invalid_finance_snapshot");
  const snapshot=raw as Record<string,unknown>;
  if(snapshot.version!==1||snapshot.complete!==true||!Array.isArray(snapshot.rows)||snapshot.rows.length>5000)
    throw Error("incomplete_finance_snapshot");
  const previousStart=micros(window.previousStart),previousEnd=micros(window.previousEnd);
  const start=micros(window.start),end=micros(window.end),statementAt=micros(snapshot.statement_at);
  if(previousStart>previousEnd||previousEnd>start||start>end||statementAt<end)
    throw Error("invalid_finance_window");
  const ids=new Set<string>();const relevant:unknown[]=[];
  for(const row of snapshot.rows){
    if(!row||typeof row!=="object"||typeof row.id!=="string"||!row.id||ids.has(row.id))throw Error("invalid_finance_order_identity");
    ids.add(row.id);
    const when=micros(row.created_at);
    if(when<previousStart||when>=end)throw Error("invalid_finance_order_window");
    if(when>=start||when<previousEnd)relevant.push(row);
  }
  // Reuse the single audited capture/refund classifier. Never sum order face
  // values or payment-success events as money, and never combine currencies.
  const evidence=reconcileStoreMerchandiseSnapshot(relevant);
  if(!evidence.ok)throw Error(evidence.code);
  const rows=[...new Set(evidence.rows.map(r=>r.currency))].sort().map(currency=>{
    const current=sum(evidence.rows.filter(r=>r.currency===currency&&micros(r.created_at)>=start));
    const previous=sum(evidence.rows.filter(r=>r.currency===currency&&micros(r.created_at)<previousEnd));
    return {currency,current,previous,
      net_delta_ratio:previous.net_cents>0?(current.net_cents-previous.net_cents)/previous.net_cents:null,
      gross_aov_cents:current.orders?Math.round(current.gross_cents/current.orders):null};
  });
  return brainFinanceSchema.parse({
    state:rows.length?"reconciled":"empty",window,statement_at:snapshot.statement_at,rows,
    source_order_count:relevant.length,
    excluded:{sandbox:relevant.filter(r=>(r as {payment_mode?:unknown}).payment_mode==="sandbox").length,
      free:relevant.filter(r=>(r as {payment_mode?:unknown}).payment_mode==="free").length,
      mixed:evidence.excluded_mixed_orders,entitlement:evidence.excluded_entitlement_orders,
      unclassified:evidence.excluded_unclassified_orders,unpaid:evidence.excluded_unpaid_orders},
    money_basis:evidence.money_basis,
    period_basis:"order_created_at_comparable_myt_weeks_current_ledger_snapshot",
    profit_cents:null,repeat_account_buyers:null,
    unavailable_metrics_reason:"historical_costs_and_account_identity_not_attested_by_v1"
  });
}
