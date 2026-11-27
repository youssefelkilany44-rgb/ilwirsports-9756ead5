import {mediaUploadJobResult} from "@/lib/store/media-catalog-contracts";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { mediaJobSchema } from "@/lib/store/media-library";

const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_upload_job",title:"Check, finalize or cancel media upload",description:"Admin-only actor-owned upload. Finalize verifies bytes and immutable checksum; retries bounded. Cancel pending or failed jobs. Status recovers persisted result.",inputSchema:{...mediaJobSchema.shape,action:z.enum(["status","finalize","cancel"])},outputSchema:{job:mediaUploadJobResult},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},handler:async({id,action},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{const s=await import("@/lib/store/media-library.server");return jsonResult(action==="status"?await s.mediaUploadStatus(g.userId,id):action==="finalize"?await s.finalizeMediaUpload(g.userId,id):await s.cancelMediaUpload(g.userId,id),"job");}catch{return refusal();}}});
