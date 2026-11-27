import {mediaImportReceipt} from "@/lib/store/media-catalog-contracts";
import {mediaTransformSchema} from "@/lib/store/media-raster";
import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaCreateSchema,mediaJobSchema,mediaListSchema,mediaEditSchema,mediaJobsListSchema,mediaImportSchema} from "@/lib/store/media-library";
const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_import_artwork",title:"Import existing public ILWIR artwork",description:"Admin only. Import direct first-party raster artwork with explicit public rights; never fetch arbitrary external hosts, signed URLs or paid originals.",inputSchema:mediaImportSchema.shape,outputSchema:{import:mediaImportReceipt},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false,idempotentHint:true},handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).importMediaArtwork(g.userId,input),"import");}catch{return refusal();}}});
