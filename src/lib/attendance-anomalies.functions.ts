/**
 * Admin Attendance Anomalies — server functions (015 T053, FR-G05).
 *
 * The sweep (migration 20261003107000) writes findings into
 * public.attendance_anomalies. This is the ONLY read/resolve path for /admin.
 *
 * AUTHORITY: every handler re-checks has_role('admin') against the
 * authenticated caller BEFORE touching data — the client is never trusted to
 * claim staff. RLS on attendance_anomalies is also admin-only for SELECT, and
 * clients hold no INSERT/UPDATE/DELETE grant; the resolve write therefore goes
 * through the service-role client only after the guard passes.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

export const ANOMALY_KINDS = [
  "shared_device",
  "impossible_travel",
  "outside_window",
  "repeated_rejects",
] as const;

type Ctx = { supabase: any; userId: string };

/**
 * One admin authority, not three: this delegates to `src/lib/staff-guard.server.ts`
 * (the same guard `admin.functions.ts` and `store/product-authority.server.ts`
 * use). It used to carry its own `has_role` copy, which is exactly the drift a
 * shared guard exists to prevent. Imported lazily so the server-only module
 * never lands in the client bundle.
 */
async function assertAdmin(_supabase: unknown, userId: string): Promise<void> {
  const { assertAdmin: assertAdminRole } = await import("@/lib/staff-guard.server");
  await assertAdminRole(userId);
}

export const listAttendanceAnomalies = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        kind: z.enum(ANOMALY_KINDS).optional(),
        includeResolved: z.boolean().optional(),
        limit: z.number().int().min(1).max(200).default(100),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    await assertAdmin(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = (supabaseAdmin as any)
      .from("attendance_anomalies")
      .select(
        "id,kind,severity,user_id,session_id,flex_match_id,device_hash,details,created_at,resolved_at,resolved_by",
      )
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (!data.includeResolved) query = query.is("resolved_at", null);
    if (data.kind) query = query.eq("kind", data.kind);

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    const list = (rows ?? []) as any[];

    const userIds = Array.from(new Set(list.map((r) => r.user_id).filter(Boolean)));
    const sessionIds = Array.from(new Set(list.map((r) => r.session_id).filter(Boolean)));

    const profiles = new Map<string, any>();
    if (userIds.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", userIds);
      for (const p of (profs ?? []) as any[]) profiles.set(p.id, p);
    }
    const sessions = new Map<string, any>();
    if (sessionIds.length) {
      const { data: sess } = await supabaseAdmin
        .from("sessions")
        .select("id,title,start_at")
        .in("id", sessionIds);
      for (const s of (sess ?? []) as any[]) sessions.set(s.id, s);
    }

    return {
      kinds: ANOMALY_KINDS,
      items: list.map((r) => ({
        id: r.id as string,
        kind: r.kind as string,
        severity: (r.severity ?? 0) as number,
        user_id: (r.user_id ?? null) as string | null,
        session_id: (r.session_id ?? null) as string | null,
        device_hash: (r.device_hash ?? null) as string | null,
        // `Json`, not `Record<string, unknown>`: a server-function result must be
        // provably serialisable, and `unknown` values are not.
        details: (r.details ?? {}) as Json,
        created_at: r.created_at as string,
        resolved_at: (r.resolved_at ?? null) as string | null,
        player: r.user_id ? (profiles.get(r.user_id) ?? null) : null,
        session: r.session_id ? (sessions.get(r.session_id) ?? null) : null,
      })),
    };
  });

export const resolveAttendanceAnomaly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    await assertAdmin(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("attendance_anomalies")
      .update({ resolved_at: new Date().toISOString(), resolved_by: userId })
      .eq("id", data.id)
      .is("resolved_at", null);
    if (error) throw new Error(error.message);
    return { ok: true as const, id: data.id };
  });
