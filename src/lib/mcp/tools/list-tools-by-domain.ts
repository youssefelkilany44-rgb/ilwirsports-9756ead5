import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import discovery,{discoveryInput,pageSchema} from "./omni-discover-capabilities";
import {errorResult} from "./_admin";
export default defineTool({
 name:"list_tools_by_domain",title:"List tools by domain and verified role",
 description:"Read the actual registered tool catalog for one supported domain. Shares the canonical role-scoped discovery and cursor contract; does not grant permission to any resource.",
 inputSchema:{...discoveryInput,domain:z.enum(["merchant","buyer","customer","developer","ai_operations"])},
 outputSchema:{result:pageSchema},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  return discovery.handler(input,ctx);
 },
});
