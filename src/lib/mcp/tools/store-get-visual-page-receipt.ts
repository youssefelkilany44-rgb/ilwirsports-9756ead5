import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { pageIdSchema } from "@/lib/store/visual-page-input";
import {pageReceiptSchema} from "@/lib/store/visual-page-input";

function refusal(e:unknown){
 const message=e instanceof Error?e.message:"";
 const safe=/^(visual_[a-z_]+|confirm_token_[a-z_]+)$/.test(message)?message:"visual_operation_failed";
 return errorResult("Page operation refused. Check inputs, current version and receipt; preview again if stale.",safe);
}
export default defineTool({
 name:"store_get_visual_page_receipt",title:"Recover visual page mutation receipt",
 description:"Admin-only receipt lookup by the requestId previously used by this actor. Works independently of the confirmation token, including after expiry. If confirm timed out, check this before retrying. A null result alone does not prove an in-flight mutation cannot still commit.",
 inputSchema:pageIdSchema.shape,outputSchema:{receipt:pageReceiptSchema.nullable()},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async({id},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await (await import("@/lib/store/visual-page.server")).getVisualPageReceipt(g.userId,id),"receipt");}catch(e){return refusal(e);}
 },
});
