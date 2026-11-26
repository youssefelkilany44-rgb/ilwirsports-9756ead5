import { z } from "zod";
import {isOrderReadTimestamp} from "./order-read-timestamp";

export const inventoryReasonSchema = z.enum(["count_correction", "received", "damaged", "lost", "other"]);
const units = z.number().int().min(0).max(2147483647);
export const inventorySnapshotSchema = z.object({
  variant_id: z.string().uuid(), product_id: z.string().uuid(),
  stock: units, reserved: units, available: units, version: z.string().regex(/^\d{1,10}(?![\s\S])/),
}).strict().refine(v => v.stock >= v.reserved && v.available === v.stock - v.reserved);
export const inventoryAdjustmentFields = {
  mode: z.enum(["preview", "confirm"]),
  variant_id: z.string().uuid(),
  new_stock: z.number().int().min(0).max(1_000_000),
  reason: inventoryReasonSchema,
  snapshot: inventorySnapshotSchema.optional(),
  confirmation_token: z.string().max(512).optional(),
};
export const inventoryAdjustmentInputSchema = z.object(inventoryAdjustmentFields).strict().superRefine((v, ctx) => {
  if (v.mode === "confirm" && (!v.snapshot || !v.confirmation_token || v.snapshot.variant_id !== v.variant_id)) {
    ctx.addIssue({code: z.ZodIssueCode.custom, message: "Confirm requires the exact preview snapshot and token"});
  }
  if (v.mode === "preview" && (v.snapshot || v.confirmation_token)) {
    ctx.addIssue({code: z.ZodIssueCode.custom, message: "Preview does not accept an old snapshot or token"});
  }
});
export type InventoryAdjustmentInput = z.infer<typeof inventoryAdjustmentInputSchema>;
export type InventorySnapshot = z.infer<typeof inventorySnapshotSchema>;
export type InventoryReason = z.infer<typeof inventoryReasonSchema>;

export const inventoryBeforeSchema = z.object({product_id:z.string().uuid(), version:z.string().regex(/^\d{1,10}(?![\s\S])/), stock:units, reserved:units}).strict();
export const inventoryAfterSchema = z.object({product_id:z.string().uuid(), stock:units, reserved:units, reason:inventoryReasonSchema}).strict();
export const inventoryReceiptSchema = z.object({
  audit_id:z.string().uuid(), changed:z.boolean(), already_applied:z.boolean(), variant_id:z.string().uuid(),
  before:inventoryBeforeSchema, after:inventoryAfterSchema,
}).strict();
export const inventoryAdjustmentResultSchema = z.discriminatedUnion("mode", [
  z.object({mode:z.literal("preview"), snapshot:inventorySnapshotSchema, new_stock:units, reason:inventoryReasonSchema, confirmation_token:z.string()}),
  z.object({mode:z.literal("confirmed"), receipt:inventoryReceiptSchema}),
]);
export type InventoryAdjustmentResult = z.infer<typeof inventoryAdjustmentResultSchema>;
export function validateInventoryTarget(snapshot:InventorySnapshot, newStock:number, reason:InventoryReason):string|null {
  if (!Number.isSafeInteger(newStock) || newStock < snapshot.reserved || newStock > 1_000_000) return "Target must be an integer between held stock and 1,000,000.";
  if (newStock === snapshot.stock) return "Stock is unchanged.";
  if (reason === "received" && newStock < snapshot.stock) return "Received stock must increase on-hand units.";
  if ((reason === "lost" || reason === "damaged") && newStock > snapshot.stock) return "Lost or damaged stock must decrease on-hand units.";
  return null;
}
export const inventoryHistoryInputSchema = z.object({variant_id:z.string().uuid(), limit:z.number().int().min(1).max(50).default(20), cursor:z.string().uuid().optional()}).strict();
export const inventoryHistoryItemSchema = z.object({id:z.string().uuid(),created_at:z.string().refine(isOrderReadTimestamp),before:inventoryBeforeSchema,after:inventoryAfterSchema}).strict();
export const inventoryHistoryResultSchema = z.object({
  items:z.array(inventoryHistoryItemSchema).max(50), next_cursor:z.string().uuid().nullable(), complete:z.boolean(),
  coverage:z.literal("manual_adjustments_only"),
}).strict().superRefine((v,ctx)=>{if((v.next_cursor===null)!==v.complete||(!v.complete&&v.items.at(-1)?.id!==v.next_cursor)||v.items.some((r,i)=>i>0&&v.items[i-1].id>=r.id)||v.items.some(r=>r.before.product_id!==r.after.product_id||r.before.reserved!==r.after.reserved||r.before.stock<r.before.reserved||r.after.stock<r.after.reserved||r.after.stock===r.before.stock))ctx.addIssue({code:"custom",message:"Invalid adjustment history evidence"});});
