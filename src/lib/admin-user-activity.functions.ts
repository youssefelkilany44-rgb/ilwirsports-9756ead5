/**
 * Admin Mission Control — recent USER activity.
 *
 * The hub already had a feed of what admins did (admin_audit_log). It had no
 * view of what users did, which is the thing the owner actually wanted to
 * watch. That signal exists: analytics_events is written from ~33 call sites
 * with { name, props, user_id, session_id, path, created_at } and is
 * admin-read under RLS.
 *
 * Admin-only, and re-checked here rather than relying on RLS alone, matching
 * listAdminAuditMutations. Reads only: no writes, no deletes.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const InputSchema = z.object({
  limit: z.number().int().min(1).max(100).default(30),
  /** Filter to one user, for "what has this person been doing?". */
  userId: z.string().uuid().optional(),
  /** Filter to one event name, e.g. "player_card_share". */
  name: z.string().min(1).max(80).optional(),
  /**
   * Admin-console traffic (every /admin/* page view writes location.resolved
   * and auth.gate.result) is the operator's own telemetry, not user activity.
   * Hidden by default so the Mission Control feed shows real players.
   */
  includeAdminTraffic: z.boolean().default(false),
});

export type UserActivityRow = {
  id: string;
  at: string;
  name: string;
  path: string | null;
  userId: string | null;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  /** Small, already-public props only — see PROP_ALLOWLIST. */
  detail: string | null;
};

/**
 * props is free-form jsonb written by many call sites. Rather than render
 * whatever happens to be in there — which is how a stray email or token ends
 * up on a screen — only these keys are surfaced, and only as short strings.
 */
const PROP_ALLOWLIST = [
  "channel",
  "aspect",
  "sport",
  "city",
  "tier",
  "source",
  "mood",
  "variant",
  "step",
  "result",
  "reason",
] as const;

export function summariseProps(props: unknown): string | null {
  if (!props || typeof props !== "object" || Array.isArray(props)) return null;
  const rec = props as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of PROP_ALLOWLIST) {
    const v = rec[key];
    if (v === null || v === undefined) continue;
    if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") continue;
    const s = String(v).trim();
    if (!s || s.length > 40) continue;
    parts.push(`${key}: ${s}`);
    if (parts.length >= 3) break;
  }
  return parts.length ? parts.join(" · ") : null;
}

export const listRecentUserActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InputSchema.parse(d ?? {}))
  .handler(async ({ data, context }): Promise<{ rows: UserActivityRow[] }> => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr) throw new Error(`role_check_failed: ${roleErr.message}`);
    if (!isAdmin) throw new Error("Forbidden: admin role required");
    return computeRecentUserActivity(supabase, data);
  });

export type RecentUserActivityInput = z.infer<typeof InputSchema>;

/** The recent-user-activity read, without the transport and role gate.
 * Shared by listRecentUserActivity and the dashboard bootstrap. */
export async function computeRecentUserActivity(
  supabase: any,
  data: RecentUserActivityInput,
): Promise<{ rows: UserActivityRow[] }> {
    let q = supabase
      .from("analytics_events")
      .select("id, name, props, user_id, path, created_at")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.userId) q = q.eq("user_id", data.userId);
    if (data.name) q = q.eq("name", data.name);
    if (!data.includeAdminTraffic) {
      // keep rows with no path (path is nullable) and rows outside /admin
      q = q.or("path.is.null,path.not.like./admin*");
    }

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    const ids = Array.from(
      new Set((rows ?? []).map((r: any) => r.user_id).filter(Boolean)),
    ) as string[];
    let profiles = new Map<string, any>();
    if (ids.length) {
      // Only the columns the authenticated role is granted; see
      // profiles-column-grants. Never widen this to phone/email/bank.
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url")
        .in("id", ids);
      profiles = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }

    return {
      rows: (rows ?? []).map((r: any) => {
        const p = r.user_id ? profiles.get(r.user_id) : null;
        return {
          id: r.id,
          at: r.created_at,
          name: r.name,
          path: r.path ?? null,
          userId: r.user_id ?? null,
          displayName: p?.display_name ?? null,
          username: p?.username ?? null,
          avatarUrl: p?.avatar_url ?? null,
          detail: summariseProps(r.props),
        };
      }),
    };
}
