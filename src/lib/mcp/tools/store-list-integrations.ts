import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireStaff,guardStaffError,STORE_ROLES} from "./_staff";
import {jsonResult,errorResult} from "./_admin";
import {visibleIntegrations,inspectIntegration,integrationStatus,integrationReadContext} from "../domains/integration-diagnostics.server";
export default defineTool({
 name:"store_list_integrations",title:"List authorized integration diagnostics",
 description:"Read current canonical catalog-feed and authorized payment-rail configuration diagnostics. Limited supported registry, not a complete external app inventory; no provider acceptance implied.",
 inputSchema:{},outputSchema:{integrations:z.array(integrationStatus),coverage:z.literal("supported_diagnostics_only")},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(_input,ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  const g=await requireStaff(ctx,STORE_ROLES);if(!g.ok)return guardStaffError(g);
  const reads=integrationReadContext();
  const integrations=await Promise.all(visibleIntegrations(g.role).map(id=>inspectIntegration(id,false,reads)));
  return jsonResult({integrations,coverage:"supported_diagnostics_only"});
 },
});
