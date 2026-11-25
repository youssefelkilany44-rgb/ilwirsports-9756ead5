/** Registered-handler discovery, not an authorization substitute. */
import type { ToolDefinition } from "@lovable.dev/mcp-js";
import type { OmniDomain, OmniRisk, OmniDomainModule, OmniToolRegistration, OmniPrincipal, OmniConfirmation, OmniIdempotency } from "./contracts";
import { LEGACY_POLICIES, type OmniAccess } from "./legacy-policies";
export type { OmniAccess } from "./legacy-policies";

export interface OmniRuntimeTool {
  name:string; title:string; description:string; domain:OmniDomain;
  access:OmniAccess; risk:OmniRisk; read_only:boolean; idempotent:boolean;
  source:"registered_handler";
  audience?:readonly OmniPrincipal[];
  confirmation?:OmniConfirmation;
  idempotency?:OmniIdempotency;
  authority?:string;
  resource_scope?:string;
}
const TOOL_NAME=/^[a-z][a-z0-9_]{0,99}$/;
// Exact reviewed policy table; never classify by tool-name prefixes.
const explicit=new WeakMap<object,OmniToolRegistration>();
let current:readonly OmniRuntimeTool[]=Object.freeze([]);
let definitions:ReadonlyMap<string,ToolDefinition<any,any>>=new Map();

export function buildOmniRegistry<T extends ToolDefinition<any,any>>(tools:readonly T[]):OmniRuntimeTool[]{
  const seen=new Set<string>();
  return tools.map(tool=>{
    const name=tool?.name;
    if(typeof name!=="string" || !TOOL_NAME.test(name))throw new Error("Omni MCP invalid tool name");
    if(seen.has(name))throw new Error("Omni MCP duplicate tool name: "+name);
    seen.add(name);
    if(typeof tool.description!=="string" || !tool.description.trim())
      throw new Error("Omni MCP missing description: "+name);
    const policy=LEGACY_POLICIES.get(name);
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
      authority:registration?.enforcement??policy?.authority??"unclassified",
      resource_scope:registration?.enforcement??policy?.resource_scope??"unclassified",
      source:"registered_handler",
    }) as OmniRuntimeTool;
  });
}
export function registerOmniRuntimeTools<T extends ToolDefinition<any,any>>(tools:T[]):T[]{
  current=Object.freeze(buildOmniRegistry(tools)); definitions=new Map(tools.map(tool=>[tool.name,tool])); return tools;
}
export function omniRegisteredSnapshot():readonly OmniRuntimeTool[]{return current;}
export function getVisibleOmniTools(catalog:readonly OmniRuntimeTool[],
  principal:{authenticated:boolean;staffRole:string|null;staffRoles?:readonly string[];isHost?:boolean}):OmniRuntimeTool[]{
  return catalog.filter(t=>{
    const a=t.audience??[];
    if(a.includes("anonymous"))return true;
    if(!principal.authenticated)return false;
    if(a.includes("customer"))return true;
    if(a.includes("host")&&principal.isHost===true)return true;
    return (principal.staffRoles??(principal.staffRole?[principal.staffRole]:[]))
      .some(role=>a.includes(role as OmniPrincipal));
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

/** Internal server guidance lookup. Never expose raw definitions to the client. */
export function visibleOmniDefinition(name:string, principal:Parameters<typeof getVisibleOmniTools>[1]):ToolDefinition<any,any>|undefined {
  if(!getVisibleOmniTools(current,principal).some(t=>t.name===name))return undefined;
  return definitions.get(name);
}