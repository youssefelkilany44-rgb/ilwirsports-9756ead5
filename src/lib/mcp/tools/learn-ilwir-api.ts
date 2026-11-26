import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper, references, recovery, visibleAliases } from "../domains/developer-reference.server";
export default defineTool({
 name:"learn_ilwir_api", title:"Learn the ILWIR API and safe agent workflow",
 description:"Read-only onboarding for authenticated agents. Explains current role-visible discovery, schema inspection, argument validation, execution and receipt verification; distinguishes merchant MCP from buyer transport.",
 inputSchema:{},
 outputSchema:{result:z.object({version:z.string(), visible_tools:z.number().int(), merchant_resource:z.string(), buyer_resource:z.string().nullable(), buyer_guidance_url:z.string().url().nullable(), merchant_guidance_url:z.string().url().nullable(), tool_manifest_url:z.string().url().nullable(), steps:z.array(z.string()), aliases:z.array(z.object({capability:z.string(),tool:z.string(),caveat:z.string()})), note:z.string()})},
 annotations:annotation,
 handler:(_,ctx)=>readDeveloper(ctx,p=>({version:docVersion, visible_tools:references(p).length, merchant_resource:"https://ilwirsports.app/mcp", buyer_resource:null, buyer_guidance_url:null, merchant_guidance_url:null, tool_manifest_url:null, steps:["Call get_my_permissions and get_mcp_health, then omni_discover_capabilities.","Search docs; fetch a reference and inspect its SDK schema.","Call validate_tool_payload. Never infer permission from schema success.","Use actual IDs from authorized list/read tools. For writes check confirmation and idempotency requirements.","Read back authoritative state and receipts; recover with omni_get_error_playbook."], aliases:visibleAliases(p), note:recovery+" Buyer transport and HTTP guidance/manifest URLs are not attested by this release. Use the registered MCP reference tools; protocol negotiation must be independently verified."}))
});