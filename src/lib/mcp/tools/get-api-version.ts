import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper, references } from "../domains/developer-reference.server";
import { OMNI_CONTRACT_VERSION } from "../domains/contracts";
export default defineTool({
 name:"get_api_version",title:"Get the executing ILWIR contract version",
 description:"Read-only. Reports the executing common contract and documentation format versions and role-visible registry size. Does not claim a deployment SHA or negotiated protocol version.",
 inputSchema:{},
 outputSchema:{result:z.object({contract_version:z.string(),documentation_version:z.string(),visible_tools:z.number().int(),note:z.string()})},
 annotations:annotation,
 handler:(_,ctx)=>readDeveloper(ctx,p=>({contract_version:OMNI_CONTRACT_VERSION,documentation_version:docVersion,visible_tools:references(p).length,note:"Read the actual MCP initialize response for negotiated protocol version and deployment metadata separately."}))
});