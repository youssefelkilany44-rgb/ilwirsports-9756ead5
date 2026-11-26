import { defineTool } from "@lovable.dev/mcp-js";
import { inventoryAdjustmentFields, inventoryAdjustmentInputSchema, inventoryAdjustmentResultSchema } from "@/lib/store/inventory-adjustment-contract";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { jsonResult, errorResult } from "./_admin";

export default defineTool({
  name:"store_adjust_inventory", title:"Preview or confirm an audited physical inventory adjustment",
  description:"Staff only. Preview a counted target on-hand quantity (not available quantity) and reason; confirm with the exact signed token and snapshot after owner authorization. Held stock cannot be consumed. Identical retries return the original receipt; no mutation on preview. Uses the existing variant stock and reservations, not a separate inventory balance.",
  inputSchema:inventoryAdjustmentFields, outputSchema:{result:inventoryAdjustmentResultSchema},
  annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(input,ctx)=>{
    const guard=await requireStaff(ctx,STORE_ROLES);
    if(!guard.ok)return guardStaffError(guard);
    const parsed=inventoryAdjustmentInputSchema.safeParse(input);
    if(!parsed.success)return errorResult("Supply the exact preview fields or a valid new preview request.","invalid_input");
    try {
      const {executeInventoryAdjustment,InventoryAdjustmentError}=await import("@/lib/store/inventory-adjustment.server");
      try { return jsonResult(await executeInventoryAdjustment(guard.userId,parsed.data),"result"); }
      catch(error) { if(error instanceof InventoryAdjustmentError)return errorResult(error.message,error.code); throw error; }
    } catch { return errorResult("Inventory result unavailable. Check the same operation receipt before retrying.","backend_unavailable"); }
  },
});
