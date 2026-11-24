import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult } from "./_admin";
import { sectionKinds, blockKinds, visualNodeSchema, visualDocumentSchema } from "@/lib/store/visual-page";

export default defineTool({
 name:"store_list_section_types",title:"Visual page authoring schema",
 description:"Admin-only authoring settings and allowed section/block types; no arbitrary code. Use stable UUIDs and parentId for nested blocks.",
 inputSchema:{},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(_,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 return jsonResult({sectionKinds,blockKinds,defaultNode:visualNodeSchema.parse({id:"00000000-0000-4000-8000-000000000001",parentId:null,kind:"rich_text",settings:{}}),documentExample:visualDocumentSchema.parse({title:"Example"}),limits:{sections:25,nodes:100,nestedDepth:3},ordering:"Sibling order is document array order."},"authoring_schema");
 },
});
