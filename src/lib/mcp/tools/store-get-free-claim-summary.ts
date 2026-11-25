import {defineTool} from "@lovable.dev/mcp-js";
import {requireStaff,guardStaffError,STORE_ROLES} from "./_staff";
import {jsonResult,errorResult} from "./_admin";
import {freeClaimSummarySchema} from "@/lib/store/free-claim-report";
export default defineTool({name:"store_get_free_claim_summary",title:"Read free claim ledger totals",
 description:"Staff only. Committed free claims, verified zero-value orders, separate account and guest identities, entitlement status and recorded download attempts. No paid revenue or inferred delivery.",
 inputSchema:{},outputSchema:{result:freeClaimSummarySchema},annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(_,ctx)=>{const g=await requireStaff(ctx,STORE_ROLES);if(!g.ok)return guardStaffError(g);
 try{return jsonResult(await (await import("@/lib/store/free-claim-report.server")).readFreeClaimSummary(g.userId),"result");}
 catch{return errorResult("Free claim report unavailable.","read_failed");}}
});
