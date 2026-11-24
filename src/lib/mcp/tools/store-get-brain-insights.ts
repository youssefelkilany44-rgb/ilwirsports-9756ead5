import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,errorResult,jsonResult} from "./_admin";
import {readStoreBrainInsights} from "@/lib/store-brain-insights.server";
export default defineTool({
 name:"store_get_brain_insights",title:"Store Brain: weekly operational insights and evidence-backed draft experiments",
 description:"Admin only. Uses the same first-party reader as the Store Brain dashboard. Recorded payment events are grouped by currency; no FX conversion, no claim of provider capture, net revenue or customer conversion. Gross order-line amounts and free claim units are distinct. Missing data fails closed. Experiments are drafts only and do not execute. Finance reconciliation uses the existing separate finance authority.",
 inputSchema:{weeks_ago:z.number().int().min(0).max(3).default(0)},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({weeks_ago},ctx)=>{
  const guard=await requireAdmin(ctx);if(!guard.ok)return guardError(guard);
  try{return jsonResult(await readStoreBrainInsights(weeks_ago),"brain_insights");}
  catch{return errorResult("Store Brain source data unavailable or incomplete.","analytics_read_failed");}
 }
});
