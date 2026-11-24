import {defineTool} from "@lovable.dev/mcp-js";
import playbook,{codeSchema,errorPlaybookOutput} from "./omni-get-error-playbook";
import {errorResult} from "./_admin";
export default defineTool({
 name:"diagnose_tool_error",title:"Diagnose a documented MCP error code",
 description:"Return the canonical safe recovery steps for a documented error code. This is code-based guidance, not a live incident trace. No retry, secret input or mutation is performed.",
 inputSchema:{code:codeSchema},outputSchema:{result:errorPlaybookOutput},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  return playbook.handler(input,ctx);
 },
});
