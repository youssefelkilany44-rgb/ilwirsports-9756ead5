import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {resolveVerifiedPrincipal,verifyClientBinding,configuredBindingPolicy} from "../domains/principal.server";
import {getVisibleOmniTools,omniRegisteredSnapshot} from "../domains/registry";
import {OMNI_CONTRACT_VERSION} from "../domains/contracts";
import {errorResult,jsonResult} from "./_admin";
const output=z.object({
 schema_version:z.literal(OMNI_CONTRACT_VERSION),request_id:z.string().uuid(),
 checked_at:z.string().datetime(),resource:z.literal("https://ilwirsports.app/mcp"),
 resource_binding:z.string(),
 authentication:z.literal("verified_sdk_identity"),role_lookup:z.literal("passed"),
 staff_roles:z.array(z.string()),host_eligible:z.boolean(),
 visible_tools:z.number().int().nonnegative(),typed_outputs:z.number().int().nonnegative(),
 granted_oauth_scopes:z.array(z.string()).max(30),scope_enforcement:z.literal("role_and_handler_checks; per_family_scope_enforcement_unproven"),
 connectivity:z.literal("this_invocation_only"),other_connector_health:z.literal("not_tested"),
 refresh_revocation:z.literal("not_tested"),note:z.string(),
}).strict();
export default defineTool({
 name:"get_mcp_health",title:"Check your current authenticated MCP connection",
 description:"Read-only diagnostic of the executing MCP handler, current verified identity, real RLS role/host lookup and caller-visible registry. No token, private identifier, external connector health or refresh/revocation assertion.",
 inputSchema:{},outputSchema:{result:output},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(_input,ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  try{
   const p=await resolveVerifiedPrincipal(ctx,true);
   if(!p.authenticated)return errorResult("Identity could not be verified.","unauthenticated");
   const registry=getVisibleOmniTools(omniRegisteredSnapshot(),p);
   const {visibleOmniDefinition}=await import("../domains/registry");
   const resource_binding=verifyClientBinding(ctx,configuredBindingPolicy());
   const result=output.parse({
    schema_version:OMNI_CONTRACT_VERSION,request_id:crypto.randomUUID(),checked_at:new Date().toISOString(),
    resource:"https://ilwirsports.app/mcp",resource_binding,authentication:"verified_sdk_identity",role_lookup:"passed",
    staff_roles:[...p.staffRoles].sort(),host_eligible:p.isHost,visible_tools:registry.length,
    typed_outputs:registry.filter(t=>visibleOmniDefinition(t.name,p)?.outputSchema!==undefined).length,
    granted_oauth_scopes:[...new Set((ctx.getScopes?.()??[]).filter(s=>typeof s==="string"&&/^[a-zA-Z0-9:._/-]{1,100}$/.test(s)))].slice(0,30),
    scope_enforcement:"role_and_handler_checks; per_family_scope_enforcement_unproven",
    connectivity:"this_invocation_only",other_connector_health:"not_tested",refresh_revocation:"not_tested",
    note:"Successful invocation and role lookup only. Check actual tools/list, resource authorization and operation receipts separately. Normal refresh is performed by the OAuth client; no other connector or deployed feature is proven.",
   });
   return jsonResult(result,"result");
  }catch{return errorResult("Current role or registry health could not be verified. Check connection and retry a read.","backend_unavailable");}
 },
});
