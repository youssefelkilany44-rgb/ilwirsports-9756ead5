import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inventoryAdjustmentInputSchema, inventoryHistoryInputSchema } from "./inventory-adjustment-contract";

export const adjustInventory = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>inventoryAdjustmentInputSchema.parse(input))
  .handler(async ({data,context})=>{
    const {executeInventoryAdjustment,InventoryAdjustmentError}=await import("./inventory-adjustment.server");
    try { return await executeInventoryAdjustment(context.userId,data); }
    catch (error) {
      if(error instanceof InventoryAdjustmentError && error.attemptOutcome==="not_applied")
        return {mode:"refused" as const,attempt_outcome:"not_applied" as const,error:{code:error.code,message:error.message}};
      throw error;
    }
  });
export const getInventoryAdjustmentHistory = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>inventoryHistoryInputSchema.parse(input))
  .handler(async ({data,context})=>{
    const {readInventoryAdjustmentHistory}=await import("./inventory-adjustment.server");
    return readInventoryAdjustmentHistory(context.userId,data);
  });
