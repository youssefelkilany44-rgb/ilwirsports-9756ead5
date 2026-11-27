import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,supabaseServiceRole,jsonResult,errorResult} from "./_admin";
import {readRecentStoreErrors,recentStoreErrorOutput} from "./_recent-store-errors";
export default defineTool({
 name:"admin_get_recent_store_errors",title:"Admin: recent redacted store errors",
 description:"Admin only. Bounded client error observations from store/product/checkout/feed routes. Never raw messages, dynamic identifiers, query strings, stack traces or contact information. Empty results describe the selected source, not all errors.",
 inputSchema:{limit:z.number().int().min(1).max(100).optional()},
 outputSchema:recentStoreErrorOutput,
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({limit},ctx)=>{
  const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await readRecentStoreErrors(supabaseServiceRole(),limit??25));}
  catch{return errorResult("Could not load redacted store errors.","errors_read_failed");}
 }
});
