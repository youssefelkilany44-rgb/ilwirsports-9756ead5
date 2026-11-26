import {z} from "zod";
import {isOrderReadTimestamp} from "./order-read-timestamp";
export const merchantOrderNoteInput=z.object({order_id:z.string().uuid(),operation_id:z.string().uuid(),body:z.string().trim().min(1).max(2000),is_internal:z.boolean().default(true)}).strict();
export const merchantOrderNoteReceipt=z.object({note_id:z.string().uuid(),order_id:z.string().uuid(),audit_id:z.string().uuid(),is_internal:z.boolean(),created_at:z.string().refine(isOrderReadTimestamp),replayed:z.boolean()}).strict();
export const merchantOrderNoteCommand=merchantOrderNoteInput.extend({confirm_token:z.string().min(1).max(512).optional()});
export const merchantOrderNoteResult=z.discriminatedUnion("state",[
 z.object({state:z.literal("preview"),order_id:z.string().uuid(),operation_id:z.string().uuid(),is_internal:z.boolean(),body_length:z.number().int().min(1).max(2000),confirm_token:z.string(),warning:z.string()}),
 z.object({state:z.literal("confirmed"),receipt:merchantOrderNoteReceipt})
]);
