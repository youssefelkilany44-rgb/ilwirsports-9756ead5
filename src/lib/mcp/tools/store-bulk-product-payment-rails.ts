import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireStaff,guardStaffError,STORE_ROLES} from "./_staff";
import {jsonResult,errorResult} from "./_admin";
import {railFlagsSchema,productRailCommandSchema,bulkProductRailResult} from "@/lib/store/product-rail-policy";
export default defineTool({name:"store_bulk_product_payment_rails",title:"Preview and confirm selected product payment rails",
 description:"Staff only. Preview at most 10 published non-QA products; return each product's effective rails, blockers and signed token. After explicit approval, confirm exact eligible product commands with both revisions and token. Independent transactions and per-product receipts; partial success is possible. No payment or secret changes.",
 inputSchema:{phase:z.enum(["preview","confirm"]),product_ids:z.array(z.string().uuid()).max(10).optional(),payment_rails:railFlagsSchema.optional(),commands:z.array(productRailCommandSchema).max(10).optional()},
 outputSchema:{result:bulkProductRailResult},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{const guard=await requireStaff(ctx,STORE_ROLES);if(!guard.ok)return guardStaffError(guard);
 try{return jsonResult(await (await import("@/lib/store/product-rail-management.server")).manageBulkProductRails(guard.userId,input),"result");}
 catch{return errorResult("Bulk rail operation refused; preview again or reconcile existing receipts.","bulk_product_rails_refused");}}
});