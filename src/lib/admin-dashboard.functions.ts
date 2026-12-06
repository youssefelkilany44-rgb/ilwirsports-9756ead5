import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeAdminAnalytics } from "@/lib/admin.functions";
import {
  computeAdminHealthTiles,
  type AdminHealthTiles,
} from "@/lib/admin-health-tiles.functions";
import {
  computeRecentUserActivity,
  type UserActivityRow,
} from "@/lib/admin-user-activity.functions";
import { computeRecentAdminActivity } from "@/lib/admin-audit-list.functions";
import type { KpiResult } from "@/lib/admin-kpi-state";

/**
 * Dashboard bootstrap. The Mission Control dashboard used to fire four
 * server functions on every load and on every refresh interval; each one
 * repeated the same auth and role checks and cost its own round trip
 * (measured live at 1.7-3.3s per call). The two bootstrap calls below keep
 * the per-section payload shapes identical while halving the round trips
 * and running one role check per batch:
 *
 *  - getAdminDashboardKpis: the 60-second pair (KPI cards + health tiles).
 *  - getAdminDashboardActivity: the 30-second pair (user + admin activity).
 *
 * The four underlying server functions stay exported and unchanged in
 * behavior for their other callers and contract tests; their post-gate
 * logic now lives in the shared compute* functions.
 */

type StaffContext = { supabase: any; userId: string };

async function requireAdmin(ctx: StaffContext) {
  const { data: isAdmin, error: roleErr } = await ctx.supabase.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (roleErr) throw new Error(`role_check_failed: ${roleErr.message}`);
  if (!isAdmin) throw new Error("Forbidden: admin role required");
}

export type AdminDashboardKpis = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the KPI
  // payload is heterogeneous; createServerFn rejects `unknown` returns.
  analytics: KpiResult<any>;
  healthTiles: AdminHealthTiles;
};

export const getAdminDashboardKpis = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminDashboardKpis> => {
    const ctx = context as StaffContext;
    await requireAdmin(ctx);
    const [analytics, healthTiles] = await Promise.all([
      computeAdminAnalytics(),
      computeAdminHealthTiles(),
    ]);
    return { analytics, healthTiles: healthTiles as AdminHealthTiles };
  });

export type AdminDashboardActivity = {
  recentUserActivity: { rows: UserActivityRow[] };
  recentAdminActivity: { rows: any[] };
};

export const getAdminDashboardActivity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminDashboardActivity> => {
    const ctx = context as StaffContext;
    await requireAdmin(ctx);
    const [recentUserActivity, recentAdminActivity] = await Promise.all([
      computeRecentUserActivity(ctx.supabase, { limit: 30, includeAdminTraffic: false }),
      computeRecentAdminActivity(ctx.supabase),
    ]);
    return { recentUserActivity, recentAdminActivity };
  });
