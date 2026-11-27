import { defineTool } from "@lovable.dev/mcp-js";
import { configCommand,paymentConfigResult } from "@/lib/store/payment-configuration";
import { requireAdmin,guardError,jsonResult,errorResult } from "./_admin";
export default defineTool({name:"store_manage_payment_configuration",title:"Preview and confirm payment configuration",
 description:"Admin only. Preview mode/global rail/domain rail changes. Return exact revision, readiness blockers, and actor-bound confirmation token. Explicit owner authorization is required before confirmation. Live requires exact GO LIVE REAL MONEY phrase plus Vault, live probe and recent live-order webhook evidence. No secret input, no charge, no raw credential output. Confirm with identical change, revision and token.",
 inputSchema:configCommand.shape,outputSchema:{result:paymentConfigResult},
 annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true,openWorldHint:true},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 try{const m=await import("@/lib/store/payment-configuration.server");await m.assertPaymentSettingsWriteAuthority(g.userId);return jsonResult(await m.managePaymentConfiguration(g.userId,input),"result");}
 catch{return errorResult("Configuration refused. Preview again and inspect readiness; reconcile any prior receipt.","configuration_refused");}}
});
