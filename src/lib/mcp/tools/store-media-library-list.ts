import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {mediaListSchema} from "@/lib/store/media-library";
import {mediaAssetListResult} from "@/lib/store/media-catalog-contracts";
export default defineTool({name:"store_media_library_list",title:"List shared media receipts",description:"Admin-only bounded search of persisted public media receipts. Does not attest current storage bytes.",
 inputSchema:mediaListSchema.shape,outputSchema:{media:mediaAssetListResult},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{return jsonResult(await(await import("@/lib/store/media-catalog.server")).listMediaAssets(g.userId,input),"media");}
 catch{return errorResult("Media catalog operation unavailable; verify the current authority and retry only with the original request ID when applicable.","media_operation_failed");}}
});
