import {mediaDerivativeReceipt} from "@/lib/store/media-catalog-contracts";
import {mediaTransformSchema} from "@/lib/store/media-raster";
import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaCreateSchema,mediaJobSchema,mediaListSchema,mediaEditSchema,mediaJobsListSchema,mediaImportSchema} from "@/lib/store/media-library";
const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_create_derivative",title:"Create optimized or focal-cropped artwork copy",description:"Admin only. Exact verified asset ID, bounded geometry, preserves original and references. Returns actual new asset and dimensions; deduplicated by content. Do not use for paid originals.",inputSchema:mediaTransformSchema.shape,outputSchema:{derivative:mediaDerivativeReceipt},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false,idempotentHint:true},handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).createMediaDerivative(g.userId,input),"derivative");}catch{return refusal();}}});
