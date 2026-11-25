import type { ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../tools/_admin";
import { STAFF_ROLES } from "../tools/_staff";

export interface OmniVerifiedPrincipal {
  authenticated: boolean;
  staffRole: string | null;
  staffRoles: readonly string[];
  isHost: boolean;
}
export interface ClientBindingPolicy {
  resource: string;
  exclusiveClients: readonly string[];
}
export type BindingResult = "resource" | "exclusive_client" | "denied";

/** Only consumes issuer-verified SDK claims, never decoded unverified payloads.
 * A broad Supabase audience alone is not resource binding. Mandatory binding needs
 * an exact issuer-signed resource or an explicitly verified exclusive OAuth client.
 */
export function verifyClientBinding(ctx:ToolContext,policy:ClientBindingPolicy):BindingResult {
  if(!ctx.isAuthenticated()||!ctx.getUserId()||!ctx.getClientId())return "denied";
  const claims=ctx.getClaims();
  if(!claims)return "denied";
  const list=(x:unknown):string[]=>typeof x==="string"?[x]:Array.isArray(x)&&x.every(v=>typeof v==="string")?x:[];
  const aud=list(claims.aud), resource=list(claims.resource);
  // Explicitly targeted tokens for another resource are never accepted.
  // Do not let a broad audience or configured client override that restriction.
  if(claims.resource!==undefined && (resource.length!==1 || resource[0]!==policy.resource))return "denied";
  const targetedAud=aud.filter(v=>/^https?:\/\//i.test(v));
  if(targetedAud.some(target=>target!==policy.resource))return "denied";
  if(!aud.length || (claims.aud!==undefined&&aud.some(a=>!a.trim())))return "denied";
  if(aud.includes(policy.resource)||resource[0]===policy.resource)return "resource";
  if(policy.exclusiveClients.includes(ctx.getClientId()!))return "exclusive_client";
  return "denied";
}
export function configuredBindingPolicy(resource:string):ClientBindingPolicy {
  return {resource,
    exclusiveClients:(process.env.ILWIR_MCP_EXCLUSIVE_CLIENT_IDS??"").split(",").map(x=>x.trim()).filter(Boolean)};
}
/** User-scoped has_role RPC and RLS host lookup. Any lookup failure is an
 * unavailable role snapshot, not proof the account lacks permission. No caching
 * across requests or trust in a caller's asserted role. */
export async function resolveVerifiedPrincipal(ctx:ToolContext,full:boolean):Promise<OmniVerifiedPrincipal> {
  const userId=ctx.getUserId();
  if(!ctx.isAuthenticated()||typeof userId!=="string"||!userId.trim()||!ctx.getToken())throw new Error("verified principal required");
  if(!full)return {authenticated:true,staffRole:null,staffRoles:[],isHost:false};
  let sb: ReturnType<typeof supabaseForUser>;
  try { sb=supabaseForUser(ctx); } catch { throw new Error("principal backend unavailable"); }
  const signal=AbortSignal.timeout(5000);
  const [roles,host]=await Promise.all([
    Promise.all(STAFF_ROLES.map(async role=>{
      try {
        const {data,error}=await sb.rpc("has_role",{_user_id:userId,_role:role}).abortSignal(signal);
        if(error||typeof data!=="boolean")throw new Error();
        return data===true?role:null;
      } catch { throw new Error("role resolution unavailable"); }
    })),
    (async()=>{
      try {
        const host=await sb.from("sessions").select("id").eq("host_id",userId).limit(1).abortSignal(signal);
        if(host.error||!Array.isArray(host.data)||host.data.some(row=>!row||typeof row.id!=="string"||!row.id.trim()))throw new Error();
        return host.data;
      } catch { throw new Error("host resolution unavailable"); }
    })(),
  ]);
  const staffRoles=roles.filter((r):r is NonNullable<typeof r>=>r!==null);
  return {authenticated:true,staffRole:staffRoles[0]??null,staffRoles,isHost:host.length>0};
}
