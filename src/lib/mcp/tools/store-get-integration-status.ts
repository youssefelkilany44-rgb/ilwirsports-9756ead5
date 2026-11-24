import {defineTool} from "@lovable.dev/mcp-js";
import {requireStaff,guardStaffError,STORE_ROLES} from "./_staff";
import {jsonResult,errorResult} from "./_admin";
import {integrationId,visibleIntegrations,inspectIntegration,integrationStatus} from "../domains/integration-diagnostics.server";
export default defineTool({
 name:"store_get_integration_status",title:"Read current integration status",
 description:"Read one supported feed or authorized payment rail from its canonical source. Payment diagnostics require admin. No secrets or external provider acceptance claims.",
 inputSchema:{id:integrationId},outputSchema:{integration:integrationStatus},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({id},ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  const g=await requireStaff(ctx,STORE_ROLES);if(!g.ok)return guardStaffError(g);
  if(!visibleIntegrations(g.role).includes(id))return errorResult("Integration not available to your role.","not_found");
  return jsonResult({integration:await inspectIntegration(id,false)});
 },
});
