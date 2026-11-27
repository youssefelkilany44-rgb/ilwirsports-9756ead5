import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaJobSchema} from "@/lib/store/media-library";
import {mediaUsageResult} from "@/lib/store/media-catalog-contracts";
export default defineTool({name:"store_get_media_usage",title:"Inspect known media references",description:"Admin-only bounded current/historical reference index; incomplete coverage visible. Never authorizes physical deletion.",
 inputSchema:mediaJobSchema.shape,outputSchema:{usage:mediaUsageResult},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{return jsonResult(await(await import("@/lib/store/media-catalog.server")).inspectMediaUsage(g.userId,input.id),"usage");}
 catch{return errorResult("Media catalog operation unavailable; verify the current authority and retry only with the original request ID when applicable.","media_operation_failed");}}
});
