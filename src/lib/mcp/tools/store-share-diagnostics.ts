import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {shareInputSchema} from "@/lib/store/share-contract";
export const inspectStoreShareTool=defineTool({
 name:"store_preview_social_share",title:"Verify live canonical share and social metadata",
 description:"Admin only. Check an eligible published product, collection, article or visual page by exact slug, anonymous WhatsApp-style HTTP fetch, canonical, OG/X tags and bounded first-party image bytes. Returns campaign, WhatsApp and X links only when verified. No cache purge, no platform-client acceptance claim. Does not share private drafts or paid files.",
 inputSchema:shareInputSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{return jsonResult(await (await import("@/lib/store/share-diagnostics.server")).inspectStoreShare(g.userId,input),"share_diagnostic")}catch{return errorResult("Share check unavailable. Verify exact published entity and configuration.","share_check_failed")}}
});
export const storeShareDomainModule={domain:"merchant",version:"1.0.0",tools:[{tool:inspectStoreShareTool,domain:"merchant",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent3",version:"1.0.0",description:"Verify a public share before handing it to a merchant"}]} as const;
