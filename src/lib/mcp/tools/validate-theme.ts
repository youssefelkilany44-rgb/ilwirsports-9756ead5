import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, readDeveloper } from "../domains/developer-reference.server";
import { visibleDefinition } from "../domains/developer-guidance.server";
import { validateTheme, validationOutput } from "../domains/developer-domain-validation.server";
export default defineTool({
 name:"validate_theme",title:"Validate a typed visual-page document",
 description:"Admin read-only. Validate the actual visual document schema including node topology, depth, unique IDs, safe media and links, accessibility fields and optional canonical publication readiness. Does not execute a theme or publish a page.",
 inputSchema:{payload_json:z.string().max(180000),require_publishable:z.boolean().default(false)},
 outputSchema:{result:validationOutput},annotations:annotation,
 handler:({payload_json,require_publishable},ctx)=>readDeveloper(ctx,p=>visibleDefinition("store_visual_page_mutate",p)?validateTheme(payload_json,require_publishable):null)
});