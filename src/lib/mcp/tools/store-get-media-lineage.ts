import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaJobSchema} from "@/lib/store/media-library";
const refusal=()=>errorResult("Media lineage unavailable.","media_operation_failed");
export default defineTool({name:"store_get_media_lineage",title:"Read verified media source receipts",description:"Admin only. Exact asset ID; returns ready upload receipts with immutable source kind, source ID/hash, public import URL, actual output dimensions and transform. Legacy provenance remains unknown.",inputSchema:mediaJobSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},handler:async({id},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).getMediaLineage(g.userId,id),"lineage");}catch{return refusal();}}});
