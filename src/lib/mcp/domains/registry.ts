/** Registered-handler discovery, not an authorization substitute. */
import type { ToolDefinition } from "@lovable.dev/mcp-js";
import type { OmniDomain, OmniRisk, OmniDomainModule, OmniToolRegistration, OmniPrincipal, OmniConfirmation, OmniIdempotency } from "./contracts";

export type OmniAccess = "public" | "customer" | "staff" | "admin" | "host" | "unclassified";
export interface OmniRuntimeTool {
  name:string; title:string; description:string; domain:OmniDomain;
  access:OmniAccess; risk:OmniRisk; read_only:boolean; idempotent:boolean;
  source:"registered_handler";
  audience?:readonly OmniPrincipal[];
  confirmation?:OmniConfirmation;
  idempotency?:OmniIdempotency;
}
const TOOL_NAME=/^[a-z][a-z0-9_]{0,99}$/;
const STAFF:readonly OmniPrincipal[]=["admin","super_admin","moderator","store_manager","tournament_manager"];
const STORE:readonly OmniPrincipal[]=["admin","super_admin","store_manager"];
const COMPETITION:readonly OmniPrincipal[]=["admin","super_admin","tournament_manager"];
const ADMIN:readonly OmniPrincipal[]=["admin"];
type Policy={domain:OmniDomain;access:OmniAccess;audience:readonly OmniPrincipal[]};
const policies=new Map<string,Policy>();
function add(names:string[],policy:Policy){for(const name of names)policies.set(name,policy);}
add(["echo"],{domain:"buyer",access:"public",audience:["anonymous","customer"]});
add(["omni_discover_capabilities","omni_get_workflow_guide","omni_get_error_playbook"],
  {domain:"developer",access:"public",audience:["anonymous","customer"]});
add(["find_sessions","get_session_brief","find_competitions","find_clubs",
  "get_my_profile","get_my_profile_summary","list_my_upcoming_sessions","get_my_session_detail",
  "list_my_orders","list_my_sessions","get_my_store_rewards_or_boosts",
  "get_my_notifications_summary","get_my_progress","get_my_orders_and_boosts",
  "get_my_qr_check_in_status","get_my_account_contact_status","mark_notifications_read",
  "update_my_profile_contact","get_match_day_checklist","host_search_venue",
  "host_session_options"],{domain:"customer",access:"customer",audience:["customer"]});
add(["admin_list_products","store_manage_kit_prices","store_manage_shipping_policy",
  "store_remote_health","store_remote_product_receipts","store_remote_import_failures",
  "store_collection_drafts","store_create_product_draft","store_update_product_draft",
  "store_manage_product_media","attach_product_media_with_confirmation","save_product_draft",
  "store_manage_promo_code","store_set_article_status"],
  {domain:"merchant",access:"staff",audience:STORE});
add(["staff_club_action"],{domain:"merchant",access:"staff",audience:STAFF});
add(["staff_team_league_action","staff_flex_match_action","staff_season_playoff_size",
  "staff_manage_league_lifecycle","staff_close_flex_season"],
  {domain:"merchant",access:"staff",audience:COMPETITION});
add(["admin_select","admin_insert","admin_update","admin_delete","admin_payments_health",
  "get_product_draft","list_product_drafts","draft_edit_store_section","publish_product_page",
  "ilwir_generate_product_media_plan","store_get_import_status","store_retry_import"],
  {domain:"merchant",access:"admin",audience:ADMIN});
add(["admin_article_agent_status","admin_article_generate_hero"],
  {domain:"ai_operations",access:"admin",audience:ADMIN});
// No prefix grants: unknown legacy tools remain registered, but are omitted
// from the companion until their actual handler policy has been reviewed.
const explicit=new WeakMap<object,OmniToolRegistration>();
let current:readonly OmniRuntimeTool[]=Object.freeze([]);

export function buildOmniRegistry<T extends ToolDefinition<any,any>>(tools:readonly T[]):OmniRuntimeTool[]{
  const seen=new Set<string>();
  return tools.map(tool=>{
    const name=tool?.name;
    if(typeof name!=="string" || !TOOL_NAME.test(name))throw new Error("Omni MCP invalid tool name");
    if(seen.has(name))throw new Error("Omni MCP duplicate tool name: "+name);
    seen.add(name);
    if(typeof tool.description!=="string" || !tool.description.trim())
      throw new Error("Omni MCP missing description: "+name);
    const policy=policies.get(name);
    const registration=explicit.get(tool);
    const audience=registration?.audience??policy?.audience??[];
    const readOnly=tool.annotations?.readOnlyHint===true;
    return Object.freeze({
      name,title:typeof tool.title==="string"&&tool.title.trim()?tool.title:name,
      description:tool.description.trim(),
      domain:registration?.domain??policy?.domain??"merchant",
      access:registration ? (audience.includes("anonymous")?"public":audience.includes("customer")?"customer":audience.includes("host")?"host":"staff") : policy?.access??"unclassified",
      audience:Object.freeze([...audience]),
      read_only:readOnly,idempotent:tool.annotations?.idempotentHint===true,
      risk:registration?.risk??(readOnly?"read":"unknown"),
      ...(registration?{confirmation:registration.confirmation,idempotency:registration.idempotency}:{}),
      source:"registered_handler",
    }) as OmniRuntimeTool;
  });
}
export function registerOmniRuntimeTools<T extends ToolDefinition<any,any>>(tools:T[]):T[]{
  current=Object.freeze(buildOmniRegistry(tools));return tools;
}
export function omniRegisteredSnapshot():readonly OmniRuntimeTool[]{return current;}
export function getVisibleOmniTools(catalog:readonly OmniRuntimeTool[],
  principal:{authenticated:boolean;staffRole:string|null;isHost?:boolean}):OmniRuntimeTool[]{
  return catalog.filter(t=>{
    const a=t.audience??[];
    if(a.includes("anonymous"))return true;
    if(!principal.authenticated)return false;
    if(a.includes("customer"))return true;
    if(a.includes("host")&&principal.isHost===true)return true;
    return principal.staffRole!==null&&a.includes(principal.staffRole as OmniPrincipal);
  });
}
/** Preserve explicit policy on exact tool object identity, not its name.
 * Handler guards remain required. No financial write may lack confirmation.
 */
export function composeOmniDomainModules(modules:readonly OmniDomainModule[]):ToolDefinition<any,any>[] {
  const seen=new Set<string>();
  const registrations:OmniToolRegistration[]=[];
  for(const module of modules){
    if(!module.version||!module.domain)throw new Error("Omni MCP domain version/owner required");
    for(const r of module.tools){
      if(r.domain!==module.domain)throw new Error("Omni MCP module domain mismatch");
      if(!r.audience.length||!r.version||!r.description.trim())throw new Error("Omni MCP incomplete tool contract");
      if(!TOOL_NAME.test(r.tool.name)||seen.has(r.tool.name))throw new Error("Omni MCP duplicate/invalid domain tool name");
      if((r.risk==="read")!==(r.tool.annotations?.readOnlyHint===true))
        throw new Error("Omni MCP read-only annotation contradicts write authority");
      if((r.risk==="financial"||r.risk==="irreversible_write")&&r.confirmation==="none")
        throw new Error("Omni MCP high-risk tool requires a confirmation contract");
      if(r.audience.includes("anonymous")&&r.risk!=="read")
        throw new Error("Omni MCP anonymous discovery requires read-only tool");
      seen.add(r.tool.name);registrations.push(r);
    }
  }
  const tools=registrations.map(r=>r.tool);
  buildOmniRegistry(tools);
  for(const r of registrations)explicit.set(r.tool,Object.freeze({...r,audience:Object.freeze([...r.audience])}));
  return tools;
}
