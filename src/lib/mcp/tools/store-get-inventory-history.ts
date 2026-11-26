import { defineTool } from "@lovable.dev/mcp-js";
import { inventoryHistoryInputSchema, inventoryHistoryResultSchema } from "@/lib/store/inventory-adjustment-contract";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult } from "./_admin";

export default defineTool({
  name:"store_get_inventory_history",title:"Read audited manual stock adjustments",
  description:"Staff only. Read a variant's manual inventory adjustment receipts with before/after and reason. Stable UUID cursor order. Covers manual corrections recorded by the audited adjustment operation; does not claim complete historical sale, reservation or transfer movements.",
  inputSchema:inventoryHistoryInputSchema.shape, outputSchema:{result:inventoryHistoryResultSchema},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(input,ctx)=>{
    const guard=await requireStaff(ctx,STORE_ROLES);
    if(!guard.ok)return guardStaffError(guard);
    try {
      const {readInventoryAdjustmentHistory}=await import("@/lib/store/inventory-adjustment.server");
      return jsonResult(await readInventoryAdjustmentHistory(guard.userId,input),"result");
    } catch { return errorResult("Inventory history unavailable. Retry the same page.","backend_unavailable"); }
  },
});
