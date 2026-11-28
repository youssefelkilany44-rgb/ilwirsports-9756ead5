import { z } from "zod";
export const shippingAssignmentInput=z.object({order_id:z.string().uuid(),shipping_rate_id:z.string().uuid().nullable(),expected_id:z.string().uuid().nullable(),operation_id:z.string().uuid()}).strict();
export const shippingAssignment=z.object({id:z.string().uuid(),order_id:z.string().uuid(),rate_id:z.string().uuid().nullable(),rate_region:z.string().nullable(),rate_label:z.string().nullable(),revision:z.number().int().positive(),created_at:z.string()}).strict();
export const shippingAssignmentReceipt=shippingAssignment.extend({replayed:z.boolean()});
export type ShippingAssignmentInput=z.infer<typeof shippingAssignmentInput>;
export type ShippingAssignment=z.infer<typeof shippingAssignment>;
export type ShippingAssignmentRead={state:"ready";assignment:ShippingAssignment|null}|{state:"unavailable";assignment:null};
export function shippingQuoteRegion(quote:unknown):string|null{
 if(!quote||typeof quote!=="object")return null;
 const q=quote as Record<string,unknown>;
 if(typeof q.quote_hash!=="string"||! /^[a-f0-9]{64}$/.test(q.quote_hash)||typeof q.shipping_region!=="string"||!q.shipping_region||!Array.isArray(q.lines)||!q.lines.length||!q.lines.every(l=>l&&l.product_kind==="physical"))return null;
 return q.shipping_region;
}
