import {defineTool} from "@lovable.dev/mcp-js";
import {requireStaff,guardStaffError,STORE_ROLES} from "./_staff";
import {jsonResult,errorResult} from "./_admin";
import {productRailCommandSchema,productRailResultSchema,productRailFailure} from "@/lib/store/product-rail-policy";
export default defineTool({name:"admin_set_product_payment_rails",title:"Preview and confirm product payment rails",
 description:"Staff only. Preview exact product and global configuration revisions, saved and effective rails, and blockers. Confirm with identical rails, both revisions and the actor-bound confirm_token after explicit user approval. Durable audit receipt; no credentials. Active paid products require an effective rail; boost XP HitPay only.",
 inputSchema:productRailCommandSchema.shape,outputSchema:{result:productRailResultSchema},
 annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireStaff(ctx,STORE_ROLES);if(!g.ok)return guardStaffError(g);
 const parsed=productRailCommandSchema.safeParse(input);if(!parsed.success)return errorResult("Invalid product rail input; inspect the tool schema.","invalid_input");
 try{const r=await (await import("@/lib/store/product-rail-management.server")).manageProductRails(g.userId,parsed.data);return jsonResult(r,"result");}
 catch(error){const failure=productRailFailure(error);return errorResult(failure.message,failure.code);}}
});
