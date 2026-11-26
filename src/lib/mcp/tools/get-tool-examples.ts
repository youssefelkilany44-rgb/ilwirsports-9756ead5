import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper, recovery } from "../domains/developer-reference.server";
import { checkToolPayload, toolNameSchema, visibleDefinition } from "../domains/developer-guidance.server";
const examples:Readonly<Record<string,readonly unknown[]>>={
 list_store_capabilities:[{limit:5}],list_tools_by_domain:[{domain:"merchant",limit:5}],diagnose_tool_error:[{code:"timeout"}],get_mcp_health:[{}],
 echo:[{text:"connection-check"}],get_my_permissions:[{}],learn_ilwir_api:[{}],get_api_version:[{}],get_deprecations:[{}],
 search_docs_chunks:[{query:"product",limit:5}],get_tool_help:[{name:"echo"}],
 introspect_store_schema:[{name:"echo"}],fetch_full_docs:[{id:"tool:echo"}],
 validate_tool_payload:[{name:"echo",payload_json:'{"text":"connection-check"}'}],
 omni_discover_capabilities:[{domain:"merchant",limit:5}],omni_get_error_playbook:[{code:"timeout"}],
 store_remote_health:[{include_capabilities:false}],store_operations_health:[{limit:5}],
 admin_list_products:[{limit:5}],store_list_orders:[{limit:5}],store_list_articles:[{limit:5}],
 store_list_pages:[{offset:0,search:""}],store_list_section_types:[{}],store_media_library_list:[{offset:0,search:""}],
 store_get_inventory_levels:[{limit:5}],store_list_low_stock:[{limit:5,threshold:10}],
 store_get_brain_finance:[{weeks_ago:0}],store_list_workflow_runs:[{}],
 store_list_integrations:[{}],store_get_integration_status:[{id:"google_feed"}],store_validate_integration:[{id:"google_feed"}],admin_feature_flags:[{action:"list",limit:10,reason:"Inspect persisted flags"}],store_get_webhook_deliveries:[{provider:"hitpay",limit:10}],
 admin_payments_health:[{reason:"Read-only payment readiness check"}],admin_article_agent_status:[{limit:5}],
 validate_store_schema:[{payload_json:'{"title":"Validation example","product_kind":"digital_download","billing_model":"free"}'}],
 validate_theme:[{payload_json:'{"title":"Validation example"}',require_publishable:false}],
 validate_component_schema:[{kind:"homepage_section",payload_json:'{"kind":"rich_text","payload":{"body":"Validation example"}}'}],
 validate_theme_codeblocks:[{language:"json",kind:"visual_document",code:'{"title":"Validation example"}'}],
 omni_get_workflow_guide:[{workflow:"media_library"},{workflow:"visual_page"},{workflow:"inventory"},{workflow:"workflow_automation"},{workflow:"integration_diagnostics"},{workflow:"customer_account"}],
};
export default defineTool({
 name:"get_tool_examples",title:"Get schema-validated safe argument examples",
 description:"Read-only curated examples validated against the actual registered input shape, never executed. No invented product, order, asset or page IDs; unavailable examples are explicitly reported.",
 inputSchema:{name:toolNameSchema},
 outputSchema:{result:z.object({version:z.string(),name:z.string(),examples_json:z.array(z.string()),coverage:z.enum(["validated_examples","not_authored"]),note:z.string()})},
 annotations:annotation,
 handler:({name},ctx)=>readDeveloper(ctx,p=>{
  const target=visibleDefinition(name,p); if(!target)return null;
  const valid=(Object.hasOwn(examples,name)?examples[name]:[]).map(x=>JSON.stringify(x)).filter(raw=>checkToolPayload(raw,target.definition.inputSchema??{}).valid);
  return {version:docVersion,name,examples_json:valid,coverage:valid.length?"validated_examples":"not_authored",note:recovery};
 })
});