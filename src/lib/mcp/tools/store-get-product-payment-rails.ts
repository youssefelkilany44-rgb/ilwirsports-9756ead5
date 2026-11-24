import {defineTool} from "@lovable.dev/mcp-js";
import {requireStaff,guardStaffError,STORE_ROLES} from "./_staff";
import {jsonResult,errorResult} from "./_admin";
import {productRailReadSchema,productRailViewSchema} from "@/lib/store/product-rail-policy";
export default defineTool({name:"store_get_product_payment_rails",title:"Read effective product payment rails",
 description:"Staff only. Saved preference, global enablement, configured provider, domain policy and effective availability by rail. No credentials or banking data. Free claims bypass rails.",
 inputSchema:productRailReadSchema.shape,outputSchema:{result:productRailViewSchema},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireStaff(ctx,STORE_ROLES);if(!g.ok)return guardStaffError(g);
 try{const r=await (await import("@/lib/store/product-rail-management.server")).readProductRailManagement(g.userId,input.product_id);return jsonResult(r,"result");}
 catch{return errorResult("Product payment configuration unavailable.","read_failed");}}
});
