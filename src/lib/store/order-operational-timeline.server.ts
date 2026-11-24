import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff,STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import { orderTimelineInput,orderTimelineResult,mergeOperationalEvents,type TimelineEvent } from "./order-operational-timeline";
import { isOrderStatus } from "@/lib/order-transitions";

export async function readOrderOperationalTimeline(actorId:string,raw:unknown){
 await assertStaff(actorId,STORE_WRITE_ROLES);
 const {order_id,limit}=orderTimelineInput.parse(raw);
 const {data:order,error}=await supabaseAdmin.from("orders").select("id,created_at,status,payment_mode,carrier,tracking_number")
 .eq("id",order_id).maybeSingle();
 if(error)throw new Error("Order unavailable.");
 if(!order)throw new Error("Order not found.");
 const [payments,refunds,audits,entitlements,notes,jobs]=await Promise.all([
  supabaseAdmin.from("payments").select("id,provider,provider_ref,status,amount_cents,currency,created_at").eq("order_id",order_id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1),
  supabaseAdmin.from("refund_requests").select("id,status,amount_cents,created_at,settled_at,restock_requested").eq("order_id",order_id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1),
  supabaseAdmin.from("store_audit_log").select("id,created_at,after").eq("entity","order").eq("entity_id",order_id).eq("action","order_status_change").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1),
  supabaseAdmin.from("product_entitlements").select("id,status,created_at").eq("order_id",order_id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1),
  supabaseAdmin.from("order_notes").select("id,created_at,is_internal").eq("order_id",order_id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1),
  supabaseAdmin.from("store_paid_delivery_jobs").select("id,kind,status,created_at").eq("order_id",order_id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1)
 ]);
 const results=[payments,refunds,audits,entitlements,notes,jobs];
 if(results.some(r=>r.error||!Array.isArray(r.data)))throw new Error("Order operational records could not all be verified.");
 const events:TimelineEvent[]=[];
 const add=(source:TimelineEvent["source"],id:string,at:string,state:string,amount_cents:number|null=null,currency:string|null=null)=>{
  events.push({source,id,at,state,amount_cents,currency});
 };
 add("order",order.id,order.created_at,"created");
 for(const r of payments.data??[])add("payment",r.id,r.created_at,"attempt_created",r.amount_cents,r.currency);
 for(const r of refunds.data??[]){
  add("refund",r.id+":request",r.created_at,"request_created",r.amount_cents);
  if(r.settled_at)add("refund",r.id+":settled",r.settled_at,"settled",r.amount_cents);
 }
 for(const r of audits.data??[]){
  const after=r.after as {status?:unknown}|null;
  if(isOrderStatus(after?.status))add(["packed","shipped","delivered"].includes(after.status)?"fulfillment":"order",r.id,r.created_at,after.status);
 }
 // Entitlement/note/job rows carry current state, not an invented transition time.
 for(const r of entitlements.data??[])add("entitlement",r.id,r.created_at,"record_created");
 for(const r of notes.data??[])add("note",r.id,r.created_at,r.is_internal?"internal_note_added":"note_added");
 for(const r of jobs.data??[])add("delivery_job",r.id,r.created_at,"job_created");
 const mode=order.payment_mode==="sandbox"||order.payment_mode==="live"||order.payment_mode==="free"?order.payment_mode:"unknown";
 return orderTimelineResult.parse({order_id:order.id,order_state:order.status,payment_mode:mode,
  payment_states:(payments.data??[]).slice(0,limit).map(r=>({id:r.id,state:r.status,provider:r.provider,amount_cents:r.amount_cents,currency:r.currency,
   manual_evidence_present:r.provider==="duitnow"&&Boolean(r.provider_ref)})),
  refund_states:(refunds.data??[]).slice(0,limit).map(r=>({id:r.id,state:r.status,amount_cents:r.amount_cents,settled_at:r.settled_at,restock_requested:r.restock_requested})),
  fulfillment:{recorded_order_state:order.status,carrier:order.carrier,tracking_present:Boolean(order.tracking_number),provider_delivery_verified:false},
  ...mergeOperationalEvents(events,limit,results.some(r=>(r.data?.length??0)>limit)),
  scope:"current_records_and_recorded_order_transitions_not_full_event_history"});
}
