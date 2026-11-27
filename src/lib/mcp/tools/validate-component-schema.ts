import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, readDeveloper } from "../domains/developer-reference.server";
import { visibleDefinition } from "../domains/developer-guidance.server";
import { validateComponent, validationOutput } from "../domains/developer-domain-validation.server";
export default defineTool({
 name:"validate_component_schema",title:"Validate typed visual nodes or homepage sections",
 description:"Admin read-only. Reuses the canonical visual node and homepage section contracts; does not write, fetch or publish content. Single-node validation does not establish full document integrity.",
 inputSchema:{kind:z.enum(["visual_node","homepage_section"]),payload_json:z.string().max(180000)},
 outputSchema:{result:validationOutput},annotations:annotation,
 handler:({kind,payload_json},ctx)=>readDeveloper(ctx,p=>visibleDefinition("store_visual_page_mutate",p)?validateComponent(kind,payload_json):null)
});