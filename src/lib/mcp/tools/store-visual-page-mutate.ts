import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { pageMutationSchema } from "@/lib/store/visual-page-input";
import {pagePreviewSchema,pageReceiptSchema} from "@/lib/store/visual-page-input";

function refusal(e:unknown){
 const message=e instanceof Error?e.message:"";
 const safe=/^(visual_[a-z_]+|confirm_token_[a-z_]+)$/.test(message)?message:"visual_operation_failed";
 return errorResult("Page operation refused. If confirmation was attempted, use store_get_visual_page_receipt with the original requestId before retrying or previewing again.",safe);
}
export default defineTool({
 name:"store_visual_page_mutate",title:"Preview or confirm visual page change",
 description:"Admin only. Real versioned pages: create, save (including section/block ordering), restore draft, publish, schedule, unpublish, rollback, archive and unarchive. For duplication/template reuse create a new page with source document. First call without token; confirm with exact returned request/token. If confirmation times out or the token expires, use store_get_visual_page_receipt with id equal to the original requestId; do not create a replacement request until its result is known. Public pages use /pages/{slug}; templates and QA drafts never publish.",
 inputSchema:{request:pageMutationSchema,token:z.string().max(512).optional()},
 outputSchema:{preview:pagePreviewSchema.optional(),receipt:pageReceiptSchema.optional()},annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false},
 handler:async({request,token},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{const service=await import("@/lib/store/visual-page.server");
  return jsonResult(token?await service.confirmPageMutation(g.userId,request,token):await service.previewPageMutation(g.userId,request),token?"receipt":"preview");}catch(e){return refusal(e);}
 },
});
