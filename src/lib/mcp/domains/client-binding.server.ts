import type { ToolContext, ToolDefinition } from "@lovable.dev/mcp-js";

export const CANONICAL_MCP_RESOURCE = "https://ilwirsports.app/mcp";
export interface ClientBindingPolicy {
  resource: string;
  exclusiveClients: readonly string[];
}
export type BindingResult = "resource" | "exclusive_client" | "denied";

function claimList(value: unknown): string[] | null {
  const values = typeof value === "string" ? [value] : value;
  return Array.isArray(values) && values.length > 0 &&
    values.every(v => typeof v === "string" && v.length > 0 && v.trim() === v)
    ? values as string[] : null;
}

/** Only use SDK issuer-verified claims, never caller input or decoded JWTs.
 * Broad project-wide Supabase audiences are insufficient on their own.
 * An explicitly foreign audience or resource cannot be overridden by an allowlist.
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
    const aud = claimList(claims.aud);
    if (!aud || aud.some(a => a !== "authenticated" && a !== policy.resource)) return "denied";
    const resource = claims.resource === undefined ? null : claimList(claims.resource);
    if (claims.resource !== undefined && (!resource || resource.length !== 1 || resource[0] !== policy.resource))
      return "denied";
    if (aud.includes(policy.resource) || resource?.[0] === policy.resource) return "resource";
    return policy.exclusiveClients.includes(client) ? "exclusive_client" : "denied";
  } catch {
    return "denied";
  }
}

/** IDs are operator-provisioned only after exclusivity is verified. Empty denies
 * broad-audience clients; no implicit trust in arbitrary registered OAuth clients. */
export function configuredBindingPolicy(resource = CANONICAL_MCP_RESOURCE): ClientBindingPolicy {
  return {resource, exclusiveClients:(process.env.ILWIR_MCP_EXCLUSIVE_CLIENT_IDS??"").split(",").map(x=>x.trim()).filter(Boolean)};
}

/** All registered transport handlers must pass binding before any tool-specific
 * role/ownership checks or database calls. This is not a replacement for them. */
export function bindMcpResource<T extends ToolDefinition<any, any>>(tool: T): T {
  const original=tool.handler as (input:any,ctx:ToolContext)=>any;
  return {...tool, handler:async(input:any,ctx:ToolContext)=>{
    if(verifyClientBinding(ctx,configuredBindingPolicy())==="denied"){
      const authenticated=ctx.isAuthenticated?.()===true;
      const code=authenticated?"resource_binding_required":"unauthenticated";
      const message=authenticated?"OAuth resource binding could not be verified.":"Sign in again to use this tool.";
      const hint=authenticated?"Reconnect to the canonical ILWIR resource or ask the operator to verify the OAuth client.":"Use the canonical ILWIR OAuth connection.";
      return {isError:true,content:[{type:"text" as const,text:"["+code+"] "+tool.name+": "+message+" \u2014 "+hint}],structuredContent:{error:{code,message,hint}}};
    }
    return original(input,ctx);
  }} as T;
}
