import {mediaCatalogAsset} from "@/lib/store/media-catalog-contracts";
import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { mediaEditSchema } from "@/lib/store/media-library";

const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_library_edit",title:"Edit verified asset details",description:"Admin-only version-checked metadata edit or archive. Does not delete bytes or modify existing references.",inputSchema:mediaEditSchema.shape,outputSchema:{asset:mediaCatalogAsset},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).editMediaAsset(g.userId,input),"asset");}catch{return refusal();}}});
