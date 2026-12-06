import { pgrstQuote } from "@/lib/postgrest-quote";
/**
 * Admin Mission Control — Audit log reader.
 *
 * Lists rows from public.admin_audit_log written by writeAdminAudit(...)
 * (Mission Control B1+B2 shape: target_table / target_id / before / after).
 *
 * Admin-only: re-checks has_role('admin') against the authenticated caller.
 * RLS on admin_audit_log also restricts SELECT to admins — this fn is the
 * single read path used by /admin/audit.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const InputSchema = z.object({
  actions: z.array(z.string()).optional(),
  targetTables: z
    .array(z.string().max(128).regex(/^[a-zA-Z0-9_.:-]+$/, "invalid table name"))
    .max(50)
    .optional(),
  actorId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});

export const listAdminAuditMutations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InputSchema.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr) throw new Error(`role_check_failed: ${roleErr.message}`);
    if (!isAdmin) throw new Error("Forbidden: admin role required");

    let q = supabase
      .from("admin_audit_log")
      .select(
        "id,created_at,actor_id,actor_email,action,target_table,target_id,resource_type,resource_id,before,after,metadata",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      // 021 T030: a unique tiebreaker makes the page order total, so equal timestamps cannot shift a row across pages.
      .order("id", { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);

    if (data.actions && data.actions.length > 0) q = q.in("action", data.actions);
    if (data.targetTables && data.targetTables.length > 0)
      q = q.or(
        data.targetTables.map((t) => `target_table.eq.${pgrstQuote(t)},resource_type.eq.${pgrstQuote(t)}`).join(","),
      );
    if (data.actorId) q = q.eq("actor_id", data.actorId);
    if (data.from) q = q.gte("created_at", data.from);
    if (data.to) q = q.lte("created_at", data.to);

    const { data: rows, error, count } = await q;
    if (error) throw new Error(error.message);

    // Hydrate actor profile (display_name + tier badge) in one round trip.
    const actorIds = Array.from(new Set((rows ?? []).map((r: any) => r.actor_id).filter(Boolean)));
    let profilesMap = new Map<string, any>();
    if (actorIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,username,avatar_url")
        .in("id", actorIds);
      profilesMap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }

    return {
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        target_table: r.target_table ?? r.resource_type ?? null,
        target_id: r.target_id ?? r.resource_id ?? null,
        actor: profilesMap.get(r.actor_id) ?? null,
      })),
      total: count ?? rows?.length ?? 0,
    };
  });

export const listAdminAuditActions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (!isAdmin) throw new Error("Forbidden: admin role required");
    const { data } = await supabase
      .from("admin_audit_log")
      .select("action,target_table,resource_type")
      .order("created_at", { ascending: false })
      .limit(500);
    const actions = new Set<string>();
    const tables = new Set<string>();
    (data ?? []).forEach((r: any) => {
      if (r.action) actions.add(r.action);
      const t = r.target_table ?? r.resource_type;
      if (t) tables.add(t);
    });
    return { actions: Array.from(actions).sort(), targetTables: Array.from(tables).sort() };
  });

/**
 * Compact feed for /admin hub — 5 most recent audit entries with actor profile.
 */
export const listRecentAdminActivity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (!isAdmin) return { rows: [] };
    return computeRecentAdminActivity(supabase);
  });

/** The five most recent audit entries with actor profiles, without the
 * transport and role gate. Shared by listRecentAdminActivity and the
 * dashboard bootstrap. */
export async function computeRecentAdminActivity(supabase: any) {
    const { data: rows } = await supabase
      .from("admin_audit_log")
      .select(
        "id,created_at,actor_id,actor_email,action,target_table,target_id,resource_type,resource_id",
      )
      .order("created_at", { ascending: false })
      .limit(5);
    const actorIds = Array.from(new Set((rows ?? []).map((r: any) => r.actor_id).filter(Boolean)));
    let profilesMap = new Map<string, any>();
    if (actorIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,username,avatar_url")
        .in("id", actorIds);
      profilesMap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }
    return {
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        target_table: r.target_table ?? r.resource_type ?? null,
        target_id: r.target_id ?? r.resource_id ?? null,
        actor: profilesMap.get(r.actor_id) ?? null,
      })),
    };
}
