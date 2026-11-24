/** Source-truth MCP registry. Derives discovery from ACTUALLY registered SDK
 * definitions, never the filesystem or stale generated manifest.
 * Visibility is a conservative recommendation. Handler and RLS permissions
 * remain authoritative on tools/call.
 */
import type { ToolDefinition } from "@lovable.dev/mcp-js";
import type { OmniDomain, OmniRisk, OmniDomainModule } from "./contracts";
export type OmniAccess = "public" | "customer" | "staff" | "admin" | "host";
export interface OmniRuntimeTool {
  name: string;
  title: string;
  description: string;
  domain: OmniDomain;
  access: OmniAccess;
  risk: OmniRisk;
  read_only: boolean;
  idempotent: boolean;
  source: "registered_handler";
}
const PUBLIC_TOOLS = new Set(["echo"]);
// Legacy merchant tools are not all equivalent: an explicit list is required
// before suggesting a tool to store_manager. All other stores default admin.
// Runtime authorization is independently enforced by the tool's own handler.
const VERIFIED_STORE_MANAGER_DISCOVERY = new Set([
  "store_manage_kit_prices","store_manage_shipping_policy","store_remote_health",
  "store_remote_product_receipts","store_remote_import_failures",
  "store_collection_drafts",
]);
const OWN_TOOLS = new Set([
  "find_sessions","get_session_brief","find_competitions","find_clubs",
  "get_my_profile","get_my_profile_summary","list_my_upcoming_sessions",
  "get_my_session_detail","list_my_orders","list_my_sessions",
  "get_my_store_rewards_or_boosts","get_my_notifications_summary",
  "get_my_progress","get_my_orders_and_boosts","get_my_qr_check_in_status",
  "get_my_account_contact_status","mark_notifications_read",
  "update_my_profile_contact","get_match_day_checklist",
]);
const TOOL_NAME = /^[a-z][a-z0-9_]{0,99}$/;
let current: readonly OmniRuntimeTool[] = Object.freeze([]);

function classify(name:string): {domain:OmniDomain;access:OmniAccess} {
  if(name.startsWith("omni_"))return {domain:"developer",access:"public"};
  if(PUBLIC_TOOLS.has(name))return {domain:"buyer",access:"public"};
  if(OWN_TOOLS.has(name))return {domain:"customer",access:"customer"};
  if(name.startsWith("admin_article_agent_"))return {domain:"ai_operations",access:"admin"};
  if(name.startsWith("admin_"))return {domain:"merchant",access:"admin"};
  if(name.startsWith("staff_"))return {domain:"merchant",access:"staff"};
  if(name.startsWith("host_"))return {domain:"customer",access:"host"};
  if(VERIFIED_STORE_MANAGER_DISCOVERY.has(name))
    return {domain:"merchant",access:"staff"};
  if(name.startsWith("store_") || name.startsWith("draft_") ||
    name.startsWith("import_") || name.startsWith("save_product_") ||
    name.startsWith("publish_product_") || name.startsWith("list_product_") ||
    name.startsWith("get_product_"))return {domain:"merchant",access:"admin"};
  // Conservative fallback: legacy tools are not auto-exposed to customers.
  return {domain:"merchant",access:"admin"};
}
export function buildOmniRegistry<T extends ToolDefinition<any,any>>(tools:readonly T[]): OmniRuntimeTool[] {
  const seen=new Set<string>();
  return tools.map(tool=>{
    const name=tool?.name;
    if(typeof name!=="string" || !TOOL_NAME.test(name))throw new Error("Omni MCP invalid tool name");
    if(seen.has(name))throw new Error("Omni MCP duplicate tool name: "+name);
    seen.add(name);
    const description=tool.description;
    if(typeof description!=="string" || !description.trim())
      throw new Error("Omni MCP missing description: "+name);
    const {domain,access}=classify(name);
    const annotations=tool.annotations ?? {};
    const readOnly=annotations.readOnlyHint===true;
    return Object.freeze({
      name, title:typeof tool.title==="string" && tool.title.trim()?tool.title:name,
      description:description.trim(),domain,access,
      read_only:readOnly,idempotent:annotations.idempotentHint===true,
      risk:readOnly?"read":"reversible_write",
      source:"registered_handler",
    }) as OmniRuntimeTool;
  });
}
export function registerOmniRuntimeTools<T extends ToolDefinition<any,any>>(tools:T[]):T[] {
  current=Object.freeze(buildOmniRegistry(tools));
  return tools;
}
export function omniRegisteredSnapshot():readonly OmniRuntimeTool[] { return current; }
export function getVisibleOmniTools(
  catalog:readonly OmniRuntimeTool[],
  principal:{authenticated:boolean;staffRole:string|null;isHost?:boolean},
):OmniRuntimeTool[] {
  return catalog.filter(t=>{
    if(t.access==="public")return true;
    if(!principal.authenticated)return false;
    if(t.access==="customer")return true;
    if(t.access==="host")return principal.isHost===true ||
      principal.staffRole==="admin" || principal.staffRole==="super_admin";
    if(t.access==="staff")return ["store_manager","admin","super_admin"]
      .includes(principal.staffRole??"");
    return principal.staffRole==="admin" || principal.staffRole==="super_admin";
  });
}

/** Compose future Agent 2–4 domain modules without changing legacy tools.
 * Explicit per-domain ownership is checked before the tool reaches /mcp.
 * Callers still run their original authorization and business services.
 */
export function composeOmniDomainModules(
  modules: readonly OmniDomainModule[],
): ToolDefinition<any,any>[] {
  const seen=new Set<string>();
  const tools:ToolDefinition<any,any>[]=[];
  for(const module of modules){
    if(!module.version || !module.domain)
      throw new Error("Omni MCP domain version/owner required");
    for(const registration of module.tools){
      if(registration.domain!==module.domain)
        throw new Error("Omni MCP module domain mismatch");
      if(!registration.audience.length || !registration.version ||
        !registration.description.trim())
        throw new Error("Omni MCP incomplete tool contract");
      if(registration.tool.name.length===0 || seen.has(registration.tool.name))
        throw new Error("Omni MCP duplicate/invalid domain tool name");
      if(registration.risk==="read" &&
        registration.tool.annotations?.readOnlyHint!==true)
        throw new Error("Omni MCP read-only annotation contradicts write authority");
      if(registration.risk!=="read" && registration.confirmation==="none" &&
        (registration.risk==="financial" || registration.risk==="irreversible_write"))
        throw new Error("Omni MCP high-risk tool requires a confirmation contract");
      seen.add(registration.tool.name);
      tools.push(registration.tool);
    }
  }
  buildOmniRegistry(tools);
  return tools;
}
