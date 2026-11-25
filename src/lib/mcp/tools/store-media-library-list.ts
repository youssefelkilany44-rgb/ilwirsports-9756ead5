import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { mediaListSchema } from "@/lib/store/media-library";

const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_library_list",title:"List shared media",description:"Admin-only search, folder and format filtering of verified public assets.",inputSchema:mediaListSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).listMediaAssets(g.userId,input),"media");}catch{return refusal();}}});
