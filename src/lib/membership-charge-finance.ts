import {z} from "zod";
import {orderReadTimestampMicros} from "@/lib/store/order-read-timestamp";
const stamp=z.string().refine(v=>orderReadTimestampMicros(v)!==null);
const cents=z.number().int().safe().positive();
const rowSchema=z.object({payment_mode:z.enum(["live","sandbox"]),charge_id:z.string().uuid(),intent_id:z.string().uuid(),currency:z.string().regex(/^[A-Z]{3}$/),amount_cents:cents,paid_at:stamp,phase:z.enum(["initial","renewal"]),event_id:z.string().min(1).max(150)}).strict();
const amounts=z.object({currency:z.string().regex(/^[A-Z]{3}$/),initial_charges:z.number().int().safe().nonnegative(),renewal_charges:z.number().int().safe().nonnegative(),gross_recorded_cents:z.number().int().safe().nonnegative()}).strict();
export const membershipChargeFinanceSchema=z.object({
 state:z.literal("available"),from:stamp,to:stamp,rows:z.array(amounts),source:z.literal("membership_charge_receipts_v2"),
 basis:z.literal("v2_committed_live_charge_receipts_only_not_net_revenue_or_mrr"),excluded_sandbox_charges:z.number().int().safe().nonnegative(),
 mrr_cents:z.null(),net_revenue_cents:z.null()
}).strict();
export type MembershipChargeFinance=z.infer<typeof membershipChargeFinanceSchema>|{state:"unavailable";reason:"charge_receipt_read_unavailable"};
export function projectMembershipChargeFinance(raw:unknown,count:unknown,from:string,to:string):MembershipChargeFinance{
 const a=orderReadTimestampMicros(from),b=orderReadTimestampMicros(to);
 const rows=rowSchema.array().max(1000).parse(raw);
 if(a===null||b===null||a>=b||count!==rows.length)throw Error("incomplete_charge_receipts");
 const seen=new Set<string>(),events=new Set<string>(),initials=new Set<string>();
 const totals=new Map<string,z.infer<typeof amounts>>();
 let excluded=0;
 for(const row of rows){
  const at=orderReadTimestampMicros(row.paid_at);
  const key=row.payment_mode+":"+row.charge_id;
  const expected=row.phase==="initial"?"hitpay:membership-initial:"+row.intent_id:"hitpay:membership-charge-v2:"+key;
  if(at===null||at<a||at>=b||seen.has(key)||events.has(row.event_id)||row.event_id!==expected||(row.phase==="initial"&&initials.has(row.intent_id)))throw Error("invalid_charge_receipt");
  seen.add(key);events.add(row.event_id);if(row.phase==="initial")initials.add(row.intent_id);
  if(row.payment_mode==="sandbox"){excluded++;continue;}
  const t=totals.get(row.currency)??{currency:row.currency,initial_charges:0,renewal_charges:0,gross_recorded_cents:0};
  if(row.phase==="initial")t.initial_charges++;else t.renewal_charges++;
  t.gross_recorded_cents+=row.amount_cents;totals.set(row.currency,amounts.parse(t));
 }
 return membershipChargeFinanceSchema.parse({state:"available",from,to,rows:[...totals.values()].sort((a,b)=>a.currency.localeCompare(b.currency)),
  source:"membership_charge_receipts_v2",basis:"v2_committed_live_charge_receipts_only_not_net_revenue_or_mrr",excluded_sandbox_charges:excluded,mrr_cents:null,net_revenue_cents:null});
}
