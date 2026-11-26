import { z } from "zod";
import { resolveProductCapabilities } from "@/lib/product-capabilities";
import { LOW_STOCK_THRESHOLD } from "@/lib/store-badges";

const uuid = z.string().length(36).uuid().transform(v=>v.toLowerCase());
const safeInteger = z.number().int().safe();
export const inventoryLevelsInput = z.object({
  product_id: uuid.optional(),
  cursor: uuid.optional(),
  limit: z.number().int().min(1).max(100).default(50),
}).strict();
export const lowStockInput = inventoryLevelsInput.extend({
  threshold: z.number().int().min(1).max(1000000).default(LOW_STOCK_THRESHOLD),
});
const rawVariant = z.object({
  id:uuid,product_id:uuid,sku:z.string().max(256).nullable(),
  size:z.string().nullable(),color:z.string().nullable(),
  stock:safeInteger,reserved:safeInteger,
  products:z.object({
    id:uuid,title:z.string().max(500),product_kind:z.literal("physical"),
    preorder:z.boolean().nullable(),is_active:z.boolean().nullable(),status:z.string().nullable(),
    fulfillment_type:z.string().nullable(),inventory_policy:z.string().nullable(),
    billing_model:z.string().nullable(),delivery_method:z.string().nullable(),payment_policy:z.string().nullable(),
    archived_at:z.string().nullable(),draft_of:z.string().nullable(),catalog_visible:z.boolean().nullable(),
  }),
});
export const inventoryLevel = z.object({
  variant_id:z.string().uuid(),product_id:z.string().uuid(),title:z.string(),sku:z.string().nullable(),
  size:z.string().nullable(),color:z.string().nullable(),on_hand:z.number().int(),reserved:z.number().int(),
  available:z.number().int().nullable(),finite:z.boolean(),catalog_live:z.boolean(),
  reconciliation_required:z.boolean(),preorder:z.boolean(),policy_supported:z.boolean(),
});
export const inventoryLevelsResult = z.object({
  items:z.array(inventoryLevel),next_cursor:z.string().uuid().nullable(),complete:z.boolean(),
  scanned:z.number().int().min(0),scope:z.literal("global_variant_inventory"),
  threshold:z.number().int().nullable(),
});
export type InventoryLevel = z.infer<typeof inventoryLevel>;
export type InventoryLevelsResult = z.infer<typeof inventoryLevelsResult>;
export function projectInventoryLevel(raw:unknown):InventoryLevel {
  const row=rawVariant.parse(raw);
  const p=row.products;
  if (row.product_id!==p.id) throw new Error("INVENTORY_PRODUCT_MISMATCH");
  const caps=resolveProductCapabilities(p);
  const invalid=row.stock<0||row.reserved<0||row.reserved>row.stock;
  return {variant_id:row.id,product_id:p.id,title:p.title,sku:row.sku,size:row.size,color:row.color,
    on_hand:row.stock,reserved:row.reserved,available:invalid?null:row.stock-row.reserved,
    finite:caps.supported&&!caps.refused&&caps.needsStockGate,
    policy_supported:caps.supported&&!caps.refused,
    catalog_live:p.is_active===true&&p.status==="published"&&!p.archived_at&&!p.draft_of&&p.catalog_visible===true,
    reconciliation_required:invalid,preorder:caps.inventoryPolicy ? caps.inventoryPolicy==="preorder" : p.preorder===true};
}
export function inventoryPage(rows:unknown[],limit:number,threshold:number|null):InventoryLevelsResult {
  const scanned=rows.slice(0,limit).map(projectInventoryLevel);
  const complete=rows.length<=limit;
  // Cursor advances through the scanned source, not the filtered subset.
  const items=threshold===null?scanned:scanned.filter(x=>x.catalog_live&&x.finite&&
    (x.reconciliation_required||(x.available!==null&&x.available<threshold)));
  return inventoryLevelsResult.parse({items,next_cursor:complete?null:scanned.at(-1)?.variant_id,
    complete,scanned:scanned.length,scope:"global_variant_inventory",threshold});
}
