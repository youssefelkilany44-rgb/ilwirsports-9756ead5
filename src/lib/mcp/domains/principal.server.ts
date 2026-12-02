import type { ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../tools/_admin";
import { STAFF_ROLES } from "../tools/_staff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isActorHostRow(value: unknown, actorId: string): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as { id?: unknown; host_id?: unknown };
  return (
    typeof row.id === "string" &&
    row.id.length === 36 &&
    UUID.test(row.id) &&
    typeof row.host_id === "string" &&
    row.host_id.length === 36 &&
    UUID.test(row.host_id) &&
    row.host_id.toLowerCase() === actorId.toLowerCase()
  );
}

export interface OmniVerifiedPrincipal {
  authenticated: boolean;
  staffRole: string | null;
  staffRoles: readonly string[];
  isHost: boolean;
}
export { verifyClientBinding, configuredBindingPolicy, type ClientBindingPolicy, type BindingResult } from "./client-binding.server";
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
  // R166: Fast 1-RTT service_role principal resolution via public.get_mcp_principal
  // when available, falling back cleanly to user-scoped has_role + RLS host lookup.
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: fast, error: fastErr } = await (supabaseAdmin as any)
      .rpc("get_mcp_principal", { _user_id: userId })
      .abortSignal(signal);
    const rawRoles =
      !fastErr && fast && typeof fast === "object"
        ? Array.isArray((fast as any).roles)
          ? (fast as any).roles
          : Array.isArray((fast as any).staff_roles)
            ? (fast as any).staff_roles
            : null
        : null;
    if (rawRoles) {
      const fastRoles = (rawRoles as unknown[]).filter(
        (r): r is string => typeof r === "string" && (STAFF_ROLES as readonly string[]).includes(r),
      );
      return {
        authenticated: true,
        staffRole: fastRoles[0] ?? null,
        staffRoles: fastRoles,
        isHost: (fast as any).is_host === true,
      };
    }
  } catch {
    // Fallback to user-scoped checks below
  }
  const [roles,host]=await Promise.all([
    Promise.all(STAFF_ROLES.map(async role=>{
      try {
        const {data,error}=await sb.rpc("has_role",{_user_id:userId,_role:role}).abortSignal(signal);
          if (error !== null || typeof data !== "boolean") throw new Error();
        return data===true?role:null;
      } catch { throw new Error("role resolution unavailable"); }
    })),
    (async()=>{
      try {
        const host = await sb
          .from("sessions")
          .select("id, host_id")
          .eq("host_id", userId)
          .limit(1)
          .abortSignal(signal);
        if (
          host.error !== null ||
          !Array.isArray(host.data) ||
          host.data.length > 1 ||
          (host.data.length === 1 && !isActorHostRow(host.data[0], userId))
        )
          throw new Error();
        return host.data;
      } catch { throw new Error("host resolution unavailable"); }
    })(),
  ]);
  const staffRoles=roles.filter((r):r is NonNullable<typeof r>=>r!==null);
  return {authenticated:true,staffRole:staffRoles[0]??null,staffRoles,isHost:host.length>0};
}
