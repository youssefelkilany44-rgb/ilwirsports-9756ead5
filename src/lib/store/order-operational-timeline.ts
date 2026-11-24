import { z } from "zod";
export const orderTimelineInput=z.object({order_id:z.string().uuid(),limit:z.number().int().min(1).max(100).default(50)}).strict();
const event=z.object({source:z.enum(["order","payment","refund","fulfillment","entitlement","note","delivery_job"]),
 id:z.string(),at:z.string(),state:z.string(),amount_cents:z.number().int().nullable(),currency:z.string().nullable()});
export const orderTimelineResult=z.object({
 order_id:z.string().uuid(),order_state:z.string(),payment_mode:z.enum(["sandbox","live","free","unknown"]),
 payment_states:z.array(z.object({id:z.string().uuid(),state:z.string(),provider:z.string(),amount_cents:z.number().int(),currency:z.string(),manual_evidence_present:z.boolean()})),
 refund_states:z.array(z.object({id:z.string().uuid(),state:z.string(),amount_cents:z.number().int(),settled_at:z.string().nullable(),restock_requested:z.boolean().nullable()})),
 fulfillment:z.object({recorded_order_state:z.string(),carrier:z.string().nullable(),tracking_present:z.boolean(),provider_delivery_verified:z.literal(false)}),
 events:z.array(event),truncated:z.boolean(),scope:z.literal("current_records_and_recorded_order_transitions_not_full_event_history"),
});
export type OrderTimelineResult=z.infer<typeof orderTimelineResult>;
export type TimelineEvent=z.infer<typeof event>;
export function mergeOperationalEvents(events:TimelineEvent[],limit:number,sourceTruncated:boolean){
 const sorted=[...events].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.source.localeCompare(b.source)||a.id.localeCompare(b.id));
 return {events:sorted.slice(0,limit),truncated:sourceTruncated||sorted.length>limit};
}
