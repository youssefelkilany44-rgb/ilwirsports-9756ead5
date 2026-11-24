import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,errorResult,jsonResult} from "./_admin";
export default defineTool({
 name:"feed_preview_diff",
 title:"Run product feed preview diff",
 description:"Admin only. Compare current public product/variant offer values with the Google/Meta/TikTok generated feed. Sellable stock, no raw inventory. Not a provider ingestion receipt.",
 inputSchema:{only_mismatches:z.boolean().optional()},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({only_mismatches},ctx)=>{
  const guard=await requireAdmin(ctx);
  if(!guard.ok)return guardError(guard);
  const {readFeedDiff,FeedDiffError}=await import("@/lib/store-feed-diff.server");
  try{const diff=await readFeedDiff();return jsonResult({...diff,rows:only_mismatches?diff.rows.filter(r=>r.warnings.length>0):diff.rows},"diff");}
  catch(e){return e instanceof FeedDiffError?errorResult(e.message,e.code):errorResult("Feed comparison unavailable","read_failed");}
 }
});
