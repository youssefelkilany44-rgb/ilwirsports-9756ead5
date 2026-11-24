import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inventoryAdjustmentInputSchema, inventoryHistoryInputSchema } from "./inventory-adjustment-contract";

export const adjustInventory = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>inventoryAdjustmentInputSchema.parse(input))
  .handler(async ({data,context})=>{
    const {executeInventoryAdjustment}=await import("./inventory-adjustment.server");
    return executeInventoryAdjustment(context.userId,data);
  });
export const getInventoryAdjustmentHistory = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>inventoryHistoryInputSchema.parse(input))
  .handler(async ({data,context})=>{
    const {readInventoryAdjustmentHistory}=await import("./inventory-adjustment.server");
    return readInventoryAdjustmentHistory(context.userId,data);
  });
