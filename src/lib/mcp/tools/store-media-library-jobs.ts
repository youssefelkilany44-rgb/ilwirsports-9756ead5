import {mediaTransformSchema} from "@/lib/store/media-raster";
import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaCreateSchema,mediaJobSchema,mediaListSchema,mediaEditSchema,mediaJobsListSchema,mediaImportSchema} from "@/lib/store/media-library";
const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_library_jobs",title:"List my media jobs",description:"Admin only. Actor-scoped durable upload and derivative job history, including failed and cancelled jobs. No signed tokens.",inputSchema:mediaJobsListSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).listMediaJobs(g.userId,input),"jobs");}catch{return refusal();}}});
