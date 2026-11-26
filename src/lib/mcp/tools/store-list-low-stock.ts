import { defineTool } from "@lovable.dev/mcp-js";
import { lowStockInput,inventoryLevelsResult } from "@/lib/store/inventory-levels";
import { requireStaff,guardStaffError,STORE_ROLES } from "./_staff";
import { jsonResult,errorResult } from "./_admin";
export default defineTool({
 name:"store_list_low_stock",title:"List low available stock for physical variants",
 description:"Staff only. Lists live finite-inventory SKUs with available units below the threshold (default 10), including invalid counts requiring reconciliation. Excludes digital, drafts and preorder/unlimited inventory. Cursor advances over scanned variants; an empty page with next_cursor is not the end. Read only; does not send stock alerts.",
 inputSchema:lowStockInput.shape,outputSchema:{result:inventoryLevelsResult},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{
  const guard=await requireStaff(ctx,STORE_ROLES);
  if(!guard.ok)return guardStaffError(guard);
  try{
   const {readInventoryLevels}=await import("@/lib/store/inventory-levels.server");
   return jsonResult(await readInventoryLevels(guard.userId,input,true),"result");
  }catch{return errorResult("Low-stock read unavailable.","backend_unavailable");}
 },
});
