/**
 * Mission Control health tiles: what broke for users, and who is using the app.
 *
 * Read-only and admin-only (role re-checked here, like listRecentUserActivity).
 * Every number is a real count from client_errors / analytics_events; a failed
 * read reports `unavailable` so the tile shows a dash, never a quiet zero.
 * Admin-console traffic (/admin/*) is excluded from user counts.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const CAP = 5000;
const DAY_MS = 86_400_000;

export type HealthTileValue =
  | { state: "ready"; value: number; truncated?: boolean }
  | { state: "unavailable" };

export type AdminHealthTiles = {
  clientErrors24h: HealthTileValue;
  usersAffected24h: HealthTileValue;
  activeUsers24h: HealthTileValue;
  generatedAt: string;
};

export function distinctNonNull(rows: Array<{ user_id: string | null }>): number {
  return new Set(rows.map((r) => r.user_id).filter((v): v is string => !!v)).size;
}

export const getAdminHealthTiles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminHealthTiles> => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr) throw new Error(`role_check_failed: ${roleErr.message}`);
    if (!isAdmin) throw new Error("Forbidden: admin role required");
    return computeAdminHealthTiles();
  });

/** The health-tile read, without the transport and role-gate wrapper.
 * Shared by getAdminHealthTiles and the dashboard bootstrap. */
export async function computeAdminHealthTiles(): Promise<AdminHealthTiles> {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - DAY_MS).toISOString();

    const [errCount, errUsers, active] = await Promise.all([
      supabaseAdmin
        .from("client_errors")
        .select("id", { count: "exact", head: true })
        .gte("last_seen_at", since),
      supabaseAdmin
        .from("client_errors")
        .select("user_id")
        .gte("last_seen_at", since)
        .not("user_id", "is", null)
        .limit(CAP),
      supabaseAdmin
        .from("analytics_events")
        .select("user_id")
        .gte("created_at", since)
        .not("user_id", "is", null)
        .or("path.is.null,path.not.like./admin*")
        .limit(CAP),
    ]);

    return {
      clientErrors24h:
        errCount.error || typeof errCount.count !== "number"
          ? { state: "unavailable" }
          : { state: "ready", value: errCount.count },
      usersAffected24h: errUsers.error
        ? { state: "unavailable" }
        : {
            state: "ready",
            value: distinctNonNull((errUsers.data ?? []) as any),
            truncated: (errUsers.data ?? []).length >= CAP,
          },
      activeUsers24h: active.error
        ? { state: "unavailable" }
        : {
            state: "ready",
            value: distinctNonNull((active.data ?? []) as any),
            truncated: (active.data ?? []).length >= CAP,
          },
      generatedAt: new Date().toISOString(),
    };
}
