// @vitest-environment node
import { describe,expect,it,vi } from "vitest";
const role=vi.hoisted(()=>({staff:"admin"}));
vi.mock("@/lib/mcp/domains/principal.server",()=>({resolveVerifiedPrincipal:vi.fn(async()=>({
 authenticated:true,staffRole:role.staff||null,staffRoles:role.staff?[role.staff]:[],isHost:false,
}))}));
import mcp from "@/lib/mcp/index";
import examples from "@/lib/mcp/tools/get-tool-examples";
import { checkToolPayload } from "@/lib/mcp/domains/developer-guidance.server";
const ctx={isAuthenticated:()=>true} as any;
const names=["store_remote_health","store_operations_health","admin_list_products","store_list_orders","store_list_articles",
"store_list_pages","store_list_section_types","store_media_library_list","store_get_inventory_levels","store_list_low_stock",
"store_get_brain_finance","store_list_workflow_runs","admin_payments_health","admin_article_agent_status","validate_store_schema",
"validate_theme","validate_component_schema","validate_theme_codeblocks","omni_get_workflow_guide",
"list_store_capabilities","list_tools_by_domain","diagnose_tool_error","get_mcp_health","store_list_integrations","store_get_integration_status","store_validate_integration","store_get_feature_flags","store_get_webhook_deliveries"];
describe("Round5 actual registry examples",()=>{
 it.each(names)("validates safe examples for %s against its real registered contract",async name=>{
  role.staff="admin";
  const t=mcp.tools.find(x=>x.name===name)!;expect(t).toBeDefined();
  const r=await examples.handler({name},ctx) as any;
  const value=r.structuredContent.result;
  expect(value.coverage).toBe("validated_examples");expect(value.examples_json.length).toBeGreaterThan(0);
  for(const raw of value.examples_json)expect(checkToolPayload(raw,t.inputSchema??{}).valid).toBe(true);
  expect(examples.outputSchema?.result.safeParse(value).success).toBe(true);
 });
 it("does not expose merchant examples to customers",async()=>{
  role.staff="";
  const r=await examples.handler({name:"admin_payments_health"},ctx) as any;
  expect(r.isError).toBe(true);expect(r.structuredContent.error.code).toBe("not_found");
 });
});