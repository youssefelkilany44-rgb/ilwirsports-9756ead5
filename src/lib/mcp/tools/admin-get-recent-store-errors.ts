import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,supabaseServiceRole,jsonResult,errorResult} from "./_admin";
import {readRecentStoreErrors,recentStoreErrorOutput} from "./_recent-store-errors";
export default defineTool({
 name:"admin_get_recent_store_errors",title:"Store: recent redacted client errors",
 description:"Admin only. Bounded recent client error records from store/product/checkout/feed routes. Never raw messages, dynamic identifiers, query strings, stack traces or user contact. A bounded empty result is not proof of zero errors.",
 inputSchema:{limit:z.number().int().min(1).max(100).default(25)},
 outputSchema:recentStoreErrorOutput,
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({limit},ctx)=>{
  const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await readRecentStoreErrors(supabaseServiceRole(),limit));}
  catch{return errorResult("Could not load redacted store errors.","errors_read_failed");}
 }
});
