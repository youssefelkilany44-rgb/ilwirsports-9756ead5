import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult } from "./_admin";
import { customerOrder, checkedCustomerResult } from "./_customer-read-contracts";
const outputSchema={orders:z.array(customerOrder).max(50)};
export default defineTool({
  name:"list_my_orders",
  title:"List my store orders",
  description:"Return the signed-in user's own recent store orders, bounded to the requested limit. Explicit owner filter and RLS; not a full financial ledger.",
  inputSchema:{limit:z.number().int().min(1).max(50).optional()},
  outputSchema,
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async({limit},ctx)=>{
    if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Not authenticated","unauthenticated");
    const {data,error}=await supabaseForUser(ctx).from("orders")
      .select("id, status, total_cents, currency, created_at, tracking_number")
      .eq("user_id",ctx.getUserId()).order("created_at",{ascending:false}).limit(limit??20);
    if(error)return errorResult("Could not load orders","orders_read_failed");
    return checkedCustomerResult(outputSchema,{orders:data??[]});
  },
});
