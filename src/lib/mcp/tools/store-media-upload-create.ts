import {mediaUploadTicket} from "@/lib/store/media-catalog-contracts";
import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { mediaCreateSchema } from "@/lib/store/media-library";

const refusal=()=>errorResult("Media operation refused. Verify role, file format, job state and database availability.","media_operation_failed");
export default defineTool({name:"store_media_upload_create",title:"Create signed private staging upload",description:"Admin only. Explicit public rights required. Returns a short-lived signed upload for exact declared bytes and MIME. Upload to this URL before finalizing. Never use for paid files.",inputSchema:mediaCreateSchema.shape,outputSchema:{upload:mediaUploadTicket},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);try{return jsonResult(await (await import("@/lib/store/media-library.server")).createMediaUpload(g.userId,input),"upload");}catch{return refusal();}}});
