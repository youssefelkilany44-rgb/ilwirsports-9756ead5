import { defineTool } from "@lovable.dev/mcp-js";
import { inventoryLevelsInput,inventoryLevelsResult } from "@/lib/store/inventory-levels";
import { requireStaff,guardStaffError,STORE_ROLES } from "./_staff";
import { jsonResult,errorResult } from "./_admin";
export default defineTool({
 name:"store_get_inventory_levels",title:"Read physical variant inventory levels",
 description:"Staff only. Real current on-hand, held and available inventory for physical variants; optional product scope and stable UUID cursor. Invalid stock is reported as reconciliation required, not silently clamped. Global inventory only, not location allocations. Follow next_cursor until complete.",
 inputSchema:inventoryLevelsInput.shape,outputSchema:{result:inventoryLevelsResult},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{
  const guard=await requireStaff(ctx,STORE_ROLES);
  if(!guard.ok)return guardStaffError(guard);
  try{
   const {readInventoryLevels}=await import("@/lib/store/inventory-levels.server");
   return jsonResult(await readInventoryLevels(guard.userId,input),"result");
  }catch{return errorResult("Inventory read unavailable.","backend_unavailable");}
 },
});
