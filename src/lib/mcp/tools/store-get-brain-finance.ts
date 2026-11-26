import {defineTool} from "@lovable.dev/mcp-js";
import {requireAdmin,guardError,errorResult,jsonResult} from "./_admin";
import {brainFinanceInput,brainFinanceSchema} from "@/lib/store-brain-finance";
export default defineTool({
  name:"store_get_brain_finance",title:"Store Brain: reconciled weekly merchandise finance",
  description:"Admin only. Verified live merchandise capture ledger minus confirmed refunds, per currency, in comparable Malaysia calendar-week order-creation cohorts. Bounded current ledger snapshot, not bank payout or cash-flow timing. Profit and account retention are unavailable without attested costs and account identity. No currency conversion or partial money success.",
  inputSchema:brainFinanceInput.shape,outputSchema:{brain_finance:brainFinanceSchema},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(input,ctx)=>{
    const guard=await requireAdmin(ctx);
    if(!guard.ok)return guardError(guard);
    try{
      const {readStoreBrainFinance}=await import("@/lib/store-brain-finance.server");
      return jsonResult(await readStoreBrainFinance(guard.userId,brainFinanceInput.parse(input).weeks_ago),"brain_finance");
    }catch{return errorResult("Weekly finance evidence unavailable; no partial totals returned.","analytics_read_failed");}
  }
});
