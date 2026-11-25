import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper, visibleAliases } from "../domains/developer-reference.server";
export default defineTool({
 name:"get_deprecations",title:"Read current documented compatibility guidance",
 description:"Read-only. Returns currently documented role-visible compatibility equivalents; does not declare an existing tool removed or deprecated without a recorded policy.",
 inputSchema:{},
 outputSchema:{result:z.object({version:z.string(),known_deprecations:z.array(z.string()),compatibility:z.array(z.object({capability:z.string(),tool:z.string(),caveat:z.string()})),note:z.string()})},
 annotations:annotation,
 handler:(_,ctx)=>readDeveloper(ctx,p=>({version:docVersion,known_deprecations:[],compatibility:visibleAliases(p),note:"No removals are declared by this reference version. This is not a provider-wide deprecation audit."}))
});