import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { pageIdSchema } from "@/lib/store/visual-page-input";
import {pageDetailSchema} from "@/lib/store/visual-page-input";

function refusal(e:unknown){
 const message=e instanceof Error?e.message:"";
 const safe=/^(visual_[a-z_]+|confirm_token_[a-z_]+)$/.test(message)?message:"visual_operation_failed";
 return errorResult("Page operation refused. Check inputs, current version and receipt; preview again if stale.",safe);
}
export default defineTool({
 name:"store_get_page",title:"Read visual page draft and revision history",
 description:"Admin-only exact working-copy document, typed section/block IDs, version, release pointers and latest 100 revision records. Use before editing.",
 inputSchema:pageIdSchema.shape,outputSchema:{page:pageDetailSchema},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async({id},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await (await import("@/lib/store/visual-page.server")).getVisualPage(g.userId,id),"page");}catch(e){return refusal(e);}
 },
});
