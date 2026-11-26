import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaReferenceBackfillSchema} from "@/lib/store/media-reference-index";
import {mediaReferenceBackfillResultSchema} from "@/lib/store/media-reference-index";
export default defineTool({name:"store_media_reference_backfill",title:"Backfill media reference source",description:"Admin-only bounded batch through the installed transactional authority. Reuse request ID for retry; never deletes or changes source records.",
 inputSchema:mediaReferenceBackfillSchema.shape,outputSchema:{referenceBackfill:mediaReferenceBackfillResultSchema},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false,idempotentHint:true},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{return jsonResult(await(await import("@/lib/store/media-catalog.server")).backfillMediaReferenceSource(g.userId,input),"referenceBackfill");}
 catch{return errorResult("Media catalog operation unavailable; verify the current authority and retry only with the original request ID when applicable.","media_operation_failed");}}
});
