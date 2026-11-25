import {defineTool} from "@lovable.dev/mcp-js";
import discovery,{discoveryInput,pageSchema} from "./omni-discover-capabilities";
import {errorResult} from "./_admin";
export default defineTool({
 name:"list_store_capabilities",title:"List role-visible merchant capabilities",
 description:"Enumerate the actual registered merchant tools visible to your verified role. Uses the canonical discovery cursor and filters; no operation execution or deployment claim.",
 inputSchema:{query:discoveryInput.query,cursor:discoveryInput.cursor,limit:discoveryInput.limit},
 outputSchema:{result:pageSchema},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  return discovery.handler({...input,domain:"merchant"},ctx);
 },
});
