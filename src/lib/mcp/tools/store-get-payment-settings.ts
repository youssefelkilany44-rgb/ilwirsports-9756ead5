import { defineTool } from "@lovable.dev/mcp-js";
import { paymentConfigView } from "@/lib/store/payment-configuration";
import { requireAdmin,guardError,jsonResult,errorResult } from "./_admin";
export default defineTool({name:"store_get_payment_settings",title:"Read effective payment configuration",
 description:"Admin only. Effective environment, credential presence/source, enabled global/domain rails and recent signed webhook diagnostics. No keys, salts, bank details or raw webhook data. Credentials present is not provider acceptance.",
 inputSchema:{},outputSchema:{result:paymentConfigView},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(_,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{const m=await import("@/lib/store/payment-configuration.server");return jsonResult(await m.readPaymentConfiguration(g.userId),"result");}
 catch{return errorResult("Payment settings unavailable.","backend_unavailable");}}
});
