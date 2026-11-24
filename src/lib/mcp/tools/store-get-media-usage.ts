import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { mediaJobSchema } from "@/lib/store/media-library";

const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_get_media_usage",title:"Inspect known media references",description:"Admin only. Bounded read-only scan of current and historical references. Never authorizes physical deletion.",inputSchema:mediaJobSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},handler:async({id},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-usage.server")).inspectMediaUsage(g.userId,id),"usage");}catch{return refusal();}}});
