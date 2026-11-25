/** Domain 5 source-backed workflows; guidance, never commerce mutations. */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, STORE_ROLES, guardStaffError } from "./_staff";
import { resolveVerifiedPrincipal, type OmniVerifiedPrincipal } from "../domains/principal.server";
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
  media_library:{
    audience:"admin",purpose:"Select existing verified artwork or complete an actor-owned signed upload.",
    tools:["store_media_library_list","store_media_upload_create","store_media_upload_job","store_media_library_edit","store_manage_product_media","admin_get_product_detail"],
    steps:["Search the verified media library by actual filename, folder or MIME; use returned asset IDs and public URLs.","If a licensed file is missing, request its real MIME and byte count and generate a fresh request ID for a signed upload. Upload the bytes only through the returned signed upload route; never expose the token or upload private paid content.","Finalize the same actor-owned job and inspect its persisted state. A pending or processing job is not an asset.","Read product/gallery identity; preview attachment, reorder or primary-image changes with the exact existing image IDs. Keep grid thumbnail, detail primary, variant artwork and video poster distinct; use a supported action only when actually available.","Confirm exact authorized changes and reread media, product state and receipt. Do not invent a video frame or claim extraction when only a poster URL was supplied."],
  },
  visual_page:{
    audience:"admin",purpose:"Create and manage versioned landing pages and typed sections without executing arbitrary code.",
    tools:["store_list_pages","store_get_page","store_list_section_types","validate_component_schema","validate_theme","validate_theme_codeblocks","store_visual_page_mutate","store_get_visual_page_receipt"],
    steps:["List pages and read the actual selected page, document, stable node IDs, revision and version. For creation use a fresh client-generated request and page ID only when the create schema requires them.","Read supported section and block kinds. Validate the complete typed document, preserving real node IDs and sibling order; no arbitrary JavaScript, CSS or HTML.","Preview the exact create/save request and inspect the private working copy. Never treat a draft as published.","For an approved release validate publish readiness and obtain a fresh preview token for the exact version. Confirm only the authorized request.","Read the actor-owned receipt and current release pointer. Check the real public page separately; if a confirmation timed out, read the receipt before retry."],
  },
  inventory:{
    audience:"merchant",purpose:"Inspect actual stock and reconcile a versioned adjustment safely.",
    tools:["admin_list_products","admin_get_product_detail","store_get_inventory_levels","store_list_low_stock","store_get_inventory_history","store_adjust_inventory","store_operations_health"],
    steps:["Discover product and variant IDs from real catalog data, not titles alone.","Read on-hand, held, available and unknown/reconciliation states. Follow cursors to completion; do not count preorder or digital items as finite inventory.","Inspect movement history and the expected stock snapshot before previewing any adjustment.","Show exact quantity delta, reason and effect; confirm only the authorized versioned adjustment with its real request and confirmation values.","Read the saved movement receipt and current inventory. Never infer stock from sales totals, clamp unknown counts to zero or replay a timed-out mutation without checking the receipt."],
  },
  order_refund:{
    audience:"merchant",purpose:"Inspect order and refund state without mixing product, membership, league or free-claim ledgers.",
    tools:["store_list_orders","store_get_order","store_update_order_status","store_refund_order","store_sales_report","store_remote_health"],
    steps:["List existing orders and select the actual order ID; read exact ownership, classification, payment mode, amount, status and fulfilment evidence.","Treat free claims and actual digital downloads separately from paid sales; do not assume an order is a product order if classification is missing. Use only filters the actual schema supports.","For refunds inspect captured provider reference, refundable balance and prior refund receipts. If the available operation lacks explicit preview/confirmation, stop and request the approved service path.","Confirm the exact authorized amount, currency and idempotency contract; never collect card data or use arbitrary admin writes.","Read provider/ledger outcome and order status before retry; a queued refund is not settled."],
  },
  payment_settings:{
    audience:"merchant",purpose:"Inspect configured product rails and safe payment readiness; never activate live mode as QA.",
    tools:["admin_list_products","admin_get_product_detail","admin_set_product_payment_rails","admin_payments_health","store_remote_health"],
    steps:["Find the real product ID and inspect effective supported payment rails. Global OFF or a locked domain must override product preferences.","Use authorized readiness checks; report configured mode and credential-presence booleans only, never secret values.","Preview the exact paid-product rail change if the registered handler supports it; do not assume global configuration or restore operations are available.","Confirm only the requested authorized change. Live-money activation requires separate explicit owner approval and the established safety mechanism.","Read back effective product/global state and distinguish readiness from a captured sandbox or live payment."],
  },
  workflow_automation:{
    audience:"admin",purpose:"Manage durable workflow definitions, command receipts and actual execution status.",
    tools:["store_list_workflow_runs","validate_workflow","store_manage_workflow"],
    steps:["Read persisted workflows, versions, budgets, history and dead letters. Use returned workflow/run IDs, or generate a new request ID for a distinct command.","Validate the actual command and allowed trigger/action/condition combination. A valid command is not authorization or an active workflow.","Preview exact command; obtain approval and confirm with the returned token only for that command/version.","Read the command receipt by request ID and then actual run/step history. A queued test is not a completed run.","On timeout inspect receipt and run state before retrying. Pause or cancel only through an authorized command; no arbitrary messages or financial actions."],
  },
  article_lifecycle:{
    audience:"admin",purpose:"Create, review and publish source-backed editorial content with durable receipts.",
    tools:["store_list_articles","store_get_article","store_create_article","store_update_article","store_set_article_status","admin_article_agent_status","admin_article_agent_plan","admin_article_editorial_overview","admin_article_generate_hero","share_article"],
    steps:["Discover actual article/product IDs and read current editorial body, author attribution, visibility and hero state.","Preserve manually authored body; use a real approved product thumbnail or verified editorial override, never fabricate author identity or generated imagery.","Inspect agent plan/status, source research, factual corrections, readiness and job receipt before requesting generation or publication.","Preview/confirm supported authorized editorial changes; a queued hero or article job is not published content.","Read the persisted article status, real public canonical page and actual publication/SEO receipts; indexing and crawler refresh cannot be guaranteed."],
  },
  store_brain:{
    audience:"admin",purpose:"Read finance, analytics and operational health with explicit evidence boundaries.",
    tools:["store_get_brain_finance","admin_get_store_analytics","store_sales_report","store_operations_health","admin_get_recent_store_errors","admin_payments_health"],
    steps:["Read exact date range, currency, report completeness and basis; distinguish captured/refunded, sandbox, live and unknown historical modes.","Separate free claims and downloads from paid sales, and unique sessions/users from event counts. If a field is unavailable report unknown, not zero.","Inspect operations, stock and payment readiness separately from revenue; do not estimate profit without historical costs.","Read actual error or synchronization receipts for diagnostics. Do not claim a provider feed, tracking or external analytics integration is healthy merely because a configuration exists."],
  },
  marketing_campaign:{
    audience:"admin",purpose:"Use only consent-aware campaign operations that exist and have independent approval.",
    tools:["admin_campaign_action","admin_send_promo_campaign","store_manage_marketing","admin_get_store_analytics"],
    steps:["Discover actual campaign or audience state and inspect only supported tool schemas. Do not guess segment IDs or contact addresses.","Preview eligibility, consent, suppression, frequency cap and exact send scope. If required safeguards or receipt tools are unavailable, stop before sending.","Use a test or preview when supported; a campaign draft, scheduled job or queued provider call does not establish delivery.","Confirm the exact approved broadcast with the supported confirmation contract; never perform a mass send as QA.","Verify real send receipts, provider outcomes, unsubscribe/suppression and performance. Do not claim unavailable FCM journey or reward-policy functionality is implemented."],
  },
  collection_management:{
    audience:"merchant",purpose:"Inspect and manage existing authorized collection drafts.",
    tools:["store_collection_drafts","admin_list_products","admin_get_product_detail","store_remote_health"],
    steps:["Discover existing collection drafts and actual product IDs; use the current action schema.","Create or update private drafts only where supported; preview exact membership, order and visibility without inventing a collection ID.","Obtain approval for any supported publication operation, otherwise keep the draft private.","Read back the actual collection state and public catalog when released; never claim rules, rollback or publication support absent from current registered handlers."],
  },
  integration_diagnostics:{
    audience:"merchant",purpose:"Inspect registered integration configuration and bounded diagnostic evidence without provider mutations.",
    tools:["store_list_integrations","store_get_integration_status","store_validate_integration","admin_get_channel_feed_status","store_get_feature_flags","store_get_webhook_deliveries"],
    steps:["List integrations visible to the verified role; use a returned integration ID.","Read configuration and run only the registered local validation; a serialized feed is not provider acceptance.","For an authorized administrator, inspect persisted flags and bounded webhook observations. Mixed ledger rows have unverified provenance; do not count them as external deliveries.","Report unavailable configuration or incomplete evidence explicitly. Do not enable a payment rail, replay a webhook or send a provider request as a diagnostic."],
  },
  customer_account:{
    audience:"customer",purpose:"Inspect only the authenticated customer's own account, orders, rewards and notifications.",
    tools:["get_my_profile","get_my_profile_summary","get_my_account_contact_status","get_my_orders_and_boosts","get_my_notifications_summary","mark_notifications_read"],
    steps:["Use the signed-in account only; never supply another user's ID.","Inspect profile and masked contact status; reveal contact details only on an explicit authorized request.","Read recent orders and authoritative reward balance; distinguish missing data from zero.","Inspect bounded notification counts and continuation; prefer specific IDs for an explicitly requested mark-read action. Bucket retries can include newly arrived notifications, so read back state before repeating."],
  },
  oauth_reconnect:{
    audience:"developer",purpose:"Diagnose canonical OAuth resource connection without bypassing JWT verification.",
    tools:["echo","store_remote_health","omni_discover_capabilities"],
    steps:["Connect to https://ilwirsports.app/mcp; confirm protected resource metadata","On ordinary expiry, use the client's supported OAuth refresh flow and canonical resource; reauthorize only if refresh/consent fails. Do not reuse a token from another resource.","Use echo then staff health, then tool discovery","Retain the working alias. Record a server correlation ID when available; distinguish authentication challenge, resource binding, role lookup, transport outage and an unclassified connector error. Never reset both connections."],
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
    } else if(plan.audience==="customer"){
      if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in to use this account workflow.","unauthenticated");
    }
    let principal:OmniVerifiedPrincipal={authenticated:false,staffRole:null,staffRoles:[],isHost:false};
    if(ctx.isAuthenticated()){
      try{
        principal=await resolveVerifiedPrincipal(ctx,true);
        if(!principal.authenticated)throw new Error("unverified principal");
        if(plan.audience==="merchant"&&(!staffRole||!principal.staffRoles.includes(staffRole)))throw new Error("role mismatch");
        if(plan.audience==="admin"&&!principal.staffRoles.some(r=>r==="admin"||r==="super_admin"))throw new Error("role mismatch");
      }catch{return errorResult("Current permissions could not be verified. Retry workflow guidance.","backend_unavailable");}
    }
    const registered=omniRegisteredSnapshot();
    const knownNames=new Set(registered.map(x=>x.name));
    const allowed=new Set(getVisibleOmniTools(registered,principal).map(x=>x.name));
    // Do not disclose restricted tools as even "unavailable" to lower roles.
    const valid=plan.tools.filter(name=>allowed.has(name));
    // Do not reveal unavailable-but-privileged names to store managers or
    // customers. Only admins can inspect the full missing-registration list.
    const unavailable=principal.staffRoles.some(r=>r==="admin"||r==="super_admin")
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
