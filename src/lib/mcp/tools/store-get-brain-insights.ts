import {defineTool} from "@lovable.dev/mcp-js";
import {brainInsightsInput,brainInsightsSchema} from "@/lib/store-brain-insights-contract";
import {requireAdmin,guardError,errorResult,jsonResult} from "./_admin";
export default defineTool({
 name:"store_get_brain_insights",title:"Store Brain: weekly operational insights and evidence-backed draft experiments",
 description:"Admin only. Uses the same first-party reader as the Store Brain dashboard. Recorded live payment events are grouped by currency; no FX conversion, no claim of provider capture, net revenue or customer conversion. Gross order-line amounts and recorded free-mode units are distinct. Missing data fails closed. Experiments are drafts only and do not execute. Finance reconciliation uses the existing separate finance authority.",
 inputSchema:brainInsightsInput.shape,outputSchema:{brain_insights:brainInsightsSchema},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{
  const guard=await requireAdmin(ctx);if(!guard.ok)return guardError(guard);
  try{const {readStoreBrainInsights}=await import("@/lib/store-brain-insights.server");return jsonResult(await readStoreBrainInsights(guard.userId,brainInsightsInput.parse(input).weeks_ago),"brain_insights");}
  catch{return errorResult("Store Brain source data unavailable or incomplete.","analytics_read_failed");}
 }
});
