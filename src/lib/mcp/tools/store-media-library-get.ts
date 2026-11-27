import {mediaCatalogAsset} from "@/lib/store/media-catalog-contracts";
import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { mediaJobSchema } from "@/lib/store/media-library";

const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_library_get",title:"Verify a shared media asset",description:"Admin only. Read exact asset ID and verify public object bytes, MIME and SHA-256.",inputSchema:mediaJobSchema.shape,outputSchema:{asset:mediaCatalogAsset},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},handler:async({id},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).readVerifiedMediaAsset(g.userId,id,false),"asset");}catch{return refusal();}}});
