import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaJobsListSchema} from "@/lib/store/media-library";
import {mediaJobListResult} from "@/lib/store/media-catalog-contracts";
export default defineTool({name:"store_media_library_jobs",title:"List my media jobs",description:"Admin-only actor-owned upload and derivative job history. Redacted failure messages, no signed credentials.",
 inputSchema:mediaJobsListSchema.shape,outputSchema:{jobs:mediaJobListResult},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{return jsonResult(await(await import("@/lib/store/media-catalog.server")).listMediaJobs(g.userId,input),"jobs");}
 catch{return errorResult("Media catalog operation unavailable; verify the current authority and retry only with the original request ID when applicable.","media_operation_failed");}}
});
