import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper, references, recovery, visibleAliases } from "../domains/developer-reference.server";
import { hasMerchantGuidanceAccess, MERCHANT_GUIDANCE_URL, TOOL_MANIFEST_URL } from "../domains/merchant-guidance";
import { BUYER_GUIDANCE_URL } from "../../ucp/buyer-guidance";
export default defineTool({
 name:"learn_ilwir_api", title:"Learn the ILWIR API and safe agent workflow",
 description:"Read-only onboarding for authenticated agents. Explains current role-visible discovery, schema inspection, argument validation, execution and receipt verification; distinguishes merchant MCP from buyer transport.",
 inputSchema:{},
 outputSchema:{result:z.object({version:z.string(), visible_tools:z.number().int(), merchant_resource:z.string(), buyer_resource:z.string(), buyer_guidance_url:z.string().url(), merchant_guidance_url:z.string().url().nullable(), tool_manifest_url:z.string().url(), steps:z.array(z.string()), aliases:z.array(z.object({capability:z.string(),tool:z.string(),caveat:z.string()})), note:z.string()})},
 annotations:annotation,
 handler:(_,ctx)=>readDeveloper(ctx,p=>({version:docVersion, visible_tools:references(p).length, merchant_resource:"https://ilwirsports.app/mcp", buyer_resource:"https://ilwirsports.app/api/ucp/mcp", buyer_guidance_url:BUYER_GUIDANCE_URL, merchant_guidance_url:hasMerchantGuidanceAccess(p)?MERCHANT_GUIDANCE_URL:null, tool_manifest_url:TOOL_MANIFEST_URL, steps:["Call get_my_permissions and get_mcp_health, then list_tools_by_domain or omni_discover_capabilities.","Search docs; fetch a reference and inspect its SDK schema.","Call validate_tool_payload. Never infer permission from schema success.","Use actual IDs from authorized list/read tools. For writes check confirmation and idempotency requirements.","Read back authoritative state and receipts; recover with diagnose_tool_error or omni_get_error_playbook."], aliases:visibleAliases(p), note:recovery+" Buyer endpoint availability and protocol negotiation must be independently verified."}))
});