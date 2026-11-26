import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { pageListSchema } from "@/lib/store/visual-page-input";
import {pageListResultSchema} from "@/lib/store/visual-page-input";

function refusal(e:unknown){
 const message=e instanceof Error?e.message:"";
 const safe=/^(visual_[a-z_]+|confirm_token_[a-z_]+)$/.test(message)?message:"visual_operation_failed";
 return errorResult("Page operation refused. Check inputs, current version and receipt; preview again if stale.",safe);
}
export default defineTool({
 name:"store_list_pages",title:"List visual pages",
 description:"Admin-only paginated listing of visual pages, templates and their revision/publication pointers. Does not include unpublished content.",
 inputSchema:pageListSchema.shape,outputSchema:{pages:pageListResultSchema},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await (await import("@/lib/store/visual-page.server")).listVisualPages(g.userId,pageListSchema.parse(input)),"pages");}catch(e){return refusal(e);}
 },
});
