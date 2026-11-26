import { z } from "zod";
import {isOrderReadTimestamp,orderReadTimestampMicros} from "./order-read-timestamp";
const timestamp=z.string().max(40).refine(isOrderReadTimestamp);
const uuid=z.string().length(36).uuid().transform(v=>v.toLowerCase());
export const orderTimelineInput=z.object({order_id:uuid,limit:z.number().int().min(1).max(100).default(50)}).strict();
const event=z.object({source:z.enum(["order","payment","refund","fulfillment","entitlement","note","delivery_job"]),
 id:z.string().max(100),at:timestamp,state:z.string().max(100),amount_cents:z.number().int().safe().nullable(),currency:z.string().max(32).nullable()});
export const orderTimelineResult=z.object({
 order_id:z.string().uuid(),order_state:z.string(),payment_mode:z.enum(["sandbox","live","free","unknown"]),
 payment_states:z.array(z.object({id:z.string().uuid(),state:z.string(),provider:z.string(),amount_cents:z.number().int(),currency:z.string(),manual_evidence_present:z.boolean()})),
 refund_states:z.array(z.object({id:z.string().uuid(),state:z.string(),amount_cents:z.number().int(),settled_at:timestamp.nullable(),restock_requested:z.boolean().nullable()})),
 fulfillment:z.object({recorded_order_state:z.string(),carrier:z.string().nullable(),tracking_present:z.boolean(),provider_delivery_verified:z.literal(false)}),
 events:z.array(event),truncated:z.boolean(),scope:z.literal("current_records_and_recorded_order_transitions_not_full_event_history"),
});
export type OrderTimelineResult=z.infer<typeof orderTimelineResult>;
export type TimelineEvent=z.infer<typeof event>;
export function mergeOperationalEvents(events:TimelineEvent[],limit:number,sourceTruncated:boolean){
 const sorted=events.map(e=>event.parse(e)).sort((a,b)=>{
  const x=orderReadTimestampMicros(a.at)!,y=orderReadTimestampMicros(b.at)!;
  return x===y?(a.source.localeCompare(b.source)||a.id.localeCompare(b.id)):(x>y?-1:1);
 });
 return {events:sorted.slice(0,limit),truncated:sourceTruncated||sorted.length>limit};
}
