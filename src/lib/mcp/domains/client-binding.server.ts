import type { ToolContext, ToolDefinition } from "@lovable.dev/mcp-js";

export const CANONICAL_MCP_RESOURCE = "https://ilwirsports.app/mcp";
export interface ClientBindingPolicy {
  resource: string;
  exclusiveClients: readonly string[];
}
export type BindingResult = "resource" | "exclusive_client" | "oauth_client" | "denied";

function normalizeUri(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function claimList(value: unknown): string[] | null {
  const values = typeof value === "string" ? [value] : value;
  return Array.isArray(values) && values.length > 0 &&
    values.every(v => typeof v === "string" && v.length > 0 && v.trim() === v)
    ? values as string[] : null;
}

/** Only use SDK issuer-verified claims, never caller input or decoded JWTs.
 * Supports RFC 8707 array inclusion for `aud` and `resource` claims.
 * An explicitly foreign audience or resource cannot be overridden by an allowlist.
 * When Supabase OAuth issues a verified client-bound token (`aud: "authenticated"`,
 * valid `client_id`) without an RFC 8707 `resource` claim (supabase/auth#2610),
 * accept it as `oauth_client` unless an explicit `ILWIR_MCP_EXCLUSIVE_CLIENT_IDS`
 * allowlist is configured.
 */
export function verifyClientBinding(ctx: ToolContext, policy: ClientBindingPolicy): BindingResult {
  try {
    const actor = ctx.getUserId();
    const client = ctx.getClientId();
    if (!ctx.isAuthenticated() || !ctx.getToken() ||
      typeof actor !== "string" || !actor.trim() ||
      typeof client !== "string" || !client.trim()) return "denied";
    const claims = ctx.getClaims();
    if (!claims) return "denied";
    const canonicalResource = normalizeUri(policy.resource);
    const aud = claimList(claims.aud);
    if (!aud) return "denied";
    const normalizedAud = aud.map(normalizeUri);
    if (normalizedAud.some(a => a !== "authenticated" && a !== canonicalResource)) return "denied";
    const resource = claims.resource === undefined ? null : claimList(claims.resource);
    if (claims.resource !== undefined) {
      if (!resource) return "denied";
      const normalizedResource = resource.map(normalizeUri);
      if (normalizedResource.some(r => r !== canonicalResource)) return "denied";
      if (normalizedResource.includes(canonicalResource)) return "resource";
      return "denied";
    }
    if (normalizedAud.includes(canonicalResource)) return "resource";
    if (policy.exclusiveClients.includes(client)) return "exclusive_client";
    if (policy.exclusiveClients.length === 0 && normalizedAud.includes("authenticated")) {
      return "oauth_client";
    }
    return "denied";
  } catch {
    return "denied";
  }
}

/** Optional operator-provisioned client allowlist. When non-empty, broad-audience
 * tokens without an explicit RFC 8707 resource claim must match an allowlisted client. */
export function configuredBindingPolicy(resource = CANONICAL_MCP_RESOURCE): ClientBindingPolicy {
  return {resource, exclusiveClients:(process.env.ILWIR_MCP_EXCLUSIVE_CLIENT_IDS??"").split(",").map(x=>x.trim()).filter(Boolean)};
}

/** All registered transport handlers must pass binding before any tool-specific
 * role/ownership checks or database calls. Diagnostic `get_mcp_health` is allowed
 * through for authenticated sessions so it can report binding status directly. */
export function bindMcpResource<T extends ToolDefinition<any, any>>(tool: T): T {
  const original=tool.handler as (input:any,ctx:ToolContext)=>any;
  return {...tool, handler:async(input:any,ctx:ToolContext)=>{
    if(verifyClientBinding(ctx,configuredBindingPolicy())==="denied"){
      const authenticated=ctx.isAuthenticated?.()===true;
      if(tool.name==="get_mcp_health"&&authenticated){
        return original(input,ctx);
      }
      const code=authenticated?"resource_binding_required":"unauthenticated";
      const message=authenticated?"OAuth resource binding could not be verified.":"Sign in again to use this tool.";
      const hint=authenticated?"Reconnect to the canonical ILWIR resource or ask the operator to verify the OAuth client.":"Use the canonical ILWIR OAuth connection.";
      return {isError:true,content:[{type:"text" as const,text:"["+code+"] "+tool.name+": "+message+" \u2014 "+hint}],structuredContent:{error:{code,message,hint}}};
    }
    return original(input,ctx);
  }} as T;
}
