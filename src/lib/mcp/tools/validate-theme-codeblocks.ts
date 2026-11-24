import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, readDeveloper } from "../domains/developer-reference.server";
import { visibleDefinition } from "../domains/developer-guidance.server";
import { validateThemeCodeblock, validationOutput } from "../domains/developer-domain-validation.server";
export default defineTool({
 name:"validate_theme_codeblocks",title:"Validate supported JSON theme settings, reject executable code",
 description:"Admin read-only. ILWIR authoring accepts typed JSON, not arbitrary JavaScript, HTML, CSS or Liquid. Validates a JSON node, homepage section or visual document against its canonical contract; explicitly rejects unsupported languages and never evaluates code.",
 inputSchema:{language:z.string().min(1).max(32),kind:z.enum(["visual_node","homepage_section","visual_document"]),code:z.string().max(180000)},
 outputSchema:{result:validationOutput},annotations:annotation,
 handler:({language,kind,code},ctx)=>readDeveloper(ctx,p=>visibleDefinition("store_visual_page_mutate",p)?validateThemeCodeblock(language,kind,code):null)
});