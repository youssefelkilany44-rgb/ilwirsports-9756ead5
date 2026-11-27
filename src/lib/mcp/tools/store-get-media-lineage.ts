import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaJobSchema} from "@/lib/store/media-library";
import {mediaLineageResult} from "@/lib/store/media-catalog-contracts";
export default defineTool({name:"store_get_media_lineage",title:"Read media source receipts",description:"Admin-only exact asset lineage from ready immutable upload receipts. Legacy provenance stays unknown. Not fresh byte verification.",
 inputSchema:mediaJobSchema.shape,outputSchema:{lineage:mediaLineageResult},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{return jsonResult(await(await import("@/lib/store/media-catalog.server")).getMediaLineage(g.userId,input.id),"lineage");}
 catch{return errorResult("Media catalog operation unavailable; verify the current authority and retry only with the original request ID when applicable.","media_operation_failed");}}
});
