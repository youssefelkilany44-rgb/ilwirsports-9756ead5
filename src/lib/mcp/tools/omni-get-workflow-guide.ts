/** Domain 5 source-backed workflows; guidance, never commerce mutations. */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, STORE_ROLES, STAFF_ROLES, guardStaffError } from "./_staff";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { getVisibleOmniTools, omniRegisteredSnapshot } from "../domains/registry";
import { OMNI_CONTRACT_VERSION } from "../domains/contracts";

const workflows={
  product_draft:{
    audience:"merchant",purpose:"Author a PRIVATE product draft without activating inventory or live checkout.",
    tools:["admin_list_products","store_create_product_draft","store_update_product_draft","list_product_drafts","get_product_draft"],
    steps:["Check the real product/category and a duplicate SKU","Create an inactive draft with accurate kind and capability atoms","Read back draft and pricing/stock; never invent product claims","Send to authorized publish workflow only after editorial review"],
  },
  product_media:{
    audience:"merchant",purpose:"Attach rights-cleared images, video, thumbnail and alternative text.",
    tools:["store_manage_product_media","attach_product_media_with_confirmation","admin_attach_product_video","ilwir_generate_product_media_plan"],
    steps:["Confirm media rights and private draft identity","Preview media origin and principal thumbnail","Use a signed confirmation action for attachment/replacement","Read back media audit; never scrape or republish unlicensed assets"],
  },
  page_sections:{
    audience:"merchant",purpose:"Draft and preview canonical storefront/homepage section edits.",
    tools:["draft_edit_store_section","save_product_draft","publish_product_page"],
    steps:["Read current released and draft page states","Edit only a private versioned draft","Preview responsive/mobile layout and current audit fingerprint","Obtain owner approval and signed confirmation before publication"],
  },
  pricing_checkout:{
    audience:"merchant",purpose:"Prove quote/receipt cents without inventing captured revenue.",
    tools:["store_manage_kit_prices","store_manage_shipping_policy","store_manage_promo_code","admin_payments_health","store_sales_report"],
    steps:["Read canonical price, tier, promotion, variants and shipping configuration","Preview quote with exact currency, cart lines and membership","Never infer paid/live receipt from order.total_cents","Check signed HitPay event, refund ledger and actual order receipt after approved sandbox execution"],
  },
  publishing:{
    audience:"merchant",purpose:"Controlled product/page/article publishing with immutable receipts.",
    tools:["store_publish_product_with_confirmation","publish_product_page","store_set_article_status","list_product_audit_events"],
    steps:["Read draft and readiness report","Require explicit owner approval and actor+target+state-bound confirmation token","Publish through existing domain owner service only","Verify signed audit and live read-back; GitHub push is not deployment proof"],
  },
  ai_jobs:{
    audience:"admin",purpose:"Inspect and supervise generation/import jobs with explicit consent.",
    tools:["store_get_import_status","store_retry_import","admin_article_agent_status","admin_article_generate_hero"],
    steps:["Inspect existing job status/receipt before retrying","Confirm action cost, state and user authorization","Invoke only the existing protected workflow","Never claim job finished from a timeout; poll persisted status and audit"],
  },
  oauth_reconnect:{
    audience:"developer",purpose:"Diagnose canonical OAuth resource connection without bypassing JWT verification.",
    tools:["echo","store_remote_health","omni_discover_capabilities"],
    steps:["Connect to https://ilwirsports.app/mcp; confirm protected resource metadata","Reauthorize with the actual Supabase issuer, exact audience and OAuth client claim","Use echo then staff health, then tool discovery","A failed duplicate alias should be repaired independently, not by deleting the working connection"],
  },
  buyer_checkout:{
    audience:"buyer",purpose:"Buyer UCP catalog/cart/checkout flow via hosted PSP, not merchant MCP.",
    tools:[],
    steps:["Discover public UCP capabilities via /.well-known/ucp","Use separate /api/ucp/mcp buyer transport when actually deployed and supported","Create buyer-scoped cart/quote with authorized token, no merchant administrative actions","Complete hosted HitPay handoff; only signed provider events confirm payment","Verify buyer-owned order receipt and post-purchase status"],
  },
} as const;
type Workflow=keyof typeof workflows;
const output=z.object({
  schema_version:z.literal(OMNI_CONTRACT_VERSION),
  workflow:z.string(),purpose:z.string(),audience:z.string(),
  steps:z.array(z.string()),registered_tools:z.array(z.string()),
  unavailable_tools:z.array(z.string()),proof_boundary:z.string(),
});
export default defineTool({
  name:"omni_get_workflow_guide",
  title:"Discover a safe ILWIR product, media, pricing, publishing or buyer workflow",
  description:"Read-only, source-checked workflow instructions for ILWIR MCP clients. Returns the existing registered tool names and required human/role confirmation; NEVER executes drafts, payments, refunds or publishing.",
  inputSchema:{workflow:z.enum(Object.keys(workflows) as [Workflow,...Workflow[]])},
  outputSchema:{result:output},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async({workflow},ctx)=>{
    const plan=workflows[workflow];
    let staffRole:string|null=null;
    if(plan.audience==="merchant"){
      const g=await requireStaff(ctx,STORE_ROLES);
      if(!g.ok)return guardStaffError(g);
      staffRole=g.role;
    } else if(plan.audience==="admin"){
      const g=await requireAdmin(ctx);
      if(!g.ok)return guardError(g);
      staffRole="admin";
    } else if(workflow==="oauth_reconnect"&&ctx.isAuthenticated()){
      const g=await requireStaff(ctx,STAFF_ROLES);
      if(g.ok)staffRole=g.role;
    }
    const registered=omniRegisteredSnapshot();
    const knownNames=new Set(registered.map(x=>x.name));
    const allowed=new Set(getVisibleOmniTools(registered,{
      authenticated:ctx.isAuthenticated(),staffRole,
    }).map(x=>x.name));
    // Do not disclose restricted tools as even "unavailable" to lower roles.
    const valid=plan.tools.filter(name=>allowed.has(name));
    // Do not reveal unavailable-but-privileged names to store managers or
    // customers. Only admins can inspect the full missing-registration list.
    const unavailable=(staffRole==="admin" || staffRole==="super_admin")
      ? plan.tools.filter(name=>!knownNames.has(name))
      : [];
    const result={
      schema_version:OMNI_CONTRACT_VERSION,
      workflow,purpose:plan.purpose,audience:plan.audience,
      steps:plan.steps.map(step=>workflow==="oauth_reconnect"&&step==="Use echo then staff health, then tool discovery"
        ? (valid.includes("store_remote_health")?"Use echo, authorized staff health, then tool discovery":"Use echo and tool discovery; staff health requires a verified merchant role.")
        : step),registered_tools:valid,unavailable_tools:unavailable,
      proof_boundary:"Registered source names are not actual remote tools/list, an approved payment, or a deployed build. Check handler schema and user authorization before tools/call.",
    };
    const parsed=output.safeParse(result);
    if(!parsed.success)return errorResult("Workflow guide could not be validated.","backend_unavailable");
    return jsonResult(parsed.data,"result");
  },
});
