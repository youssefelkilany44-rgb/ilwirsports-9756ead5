import { defineTool } from "@lovable.dev/mcp-js";
import { paymentHistoryInput,paymentHistoryResult } from "@/lib/store/payment-configuration";
import { requireAdmin,guardError,jsonResult,errorResult } from "./_admin";
export default defineTool({name:"store_get_payment_settings_history",title:"Read sanitized payment settings history",
 description:"Admin only. Recent configuration audit receipts, revision transitions and allowlisted change fields. No raw metadata or credentials. Bounded history.",
 inputSchema:paymentHistoryInput.shape,outputSchema:{result:paymentHistoryResult},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{const m=await import("@/lib/store/payment-configuration.server");return jsonResult(await m.readPaymentConfigurationHistory(g.userId,input),"result");}
 catch{return errorResult("Payment history unavailable.","backend_unavailable");}}
});
