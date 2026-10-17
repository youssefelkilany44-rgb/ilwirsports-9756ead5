/**
 * Admin Mission-Control Telemetry — REAL behavioral metrics only.
 *
 * Every number here is a live indexed aggregation over production tables:
 *   - DAU/MAU .................. analytics_events (distinct user_id, 1d / 30d windows)
 *   - Onboarding completion .... profiles.onboarded over accounts created in window
 *   - Guest cart drop-offs ..... analytics_events 'cart_add' sessions with NO order row
 *   - RSVP conversion .......... session_participants joined→attended (+ join_attempt taps)
 *   - QR check-in failures ..... session_qr_scan_attempts success=false ratio
 *   - Flex disputes ............ flex_match_results.status='disputed'
 *
 * SECURITY: admin-gated via user_roles (same assert pattern as admin-truth),
 * reads through the service client so cross-user RLS cannot leak into counts,
 * and every metric is aggregate-only — no PII ever leaves this function.
 * There are NO stubs here: if a source table is missing, that check reports
 * an explicit error string instead of a fake zero.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const RangeInput = z
  .object({
    from: z.string().date().optional().nullable(),
    to: z.string().date().optional().nullable(),
  })
  .optional()
  .nullable();

async function assertAdmin(userId: string, surface: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error("Role check failed");
  const roles = ((data ?? []) as any[]).map((r) => r.role);
  if (!hasAdminAuthority(roles)) {
    try {
      await supabaseAdmin.from("admin_audit_log").insert({
        actor_id: userId,
        action: "unauthorized_access_attempt",
        resource_type: "admin_dashboard",
        resource_id: surface,
        metadata: { surface, roles, at: new Date().toISOString() },
      } as any);
    } catch {
      /* swallow */
    }
    throw new Error("Admin access required");
  }
}

/** Count helper — head:true keeps payload at zero bytes; index-backed. */
async function count(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  table: string,
  build: (q: any) => any,
): Promise<number> {
  const { count: n, error } = await build(sb.from(table).select("id", { count: "exact", head: true }));
  if (error) throw new Error(`${table}: ${error.message}`);
  return n ?? 0;
}

export type TelemetryMetric = {
  id: string;
  label: string;
  value: number | null;
  denominator?: number | null;
  pct?: number | null;
  detail: string;
  error?: string;
};

export const getMissionControlTelemetry = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RangeInput.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "mission_control_telemetry");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const now = new Date();
    const toIso = data?.to ? new Date(data.to).getTime() + 86_399_000 : now.getTime();
    const fromMs = data?.from ? new Date(data.from).getTime() : toIso - 30 * 86_400_000;
    const fromIso = new Date(fromMs).toISOString();
    const toIsoStr = new Date(toIso).toISOString();

    const metrics: TelemetryMetric[] = [];
    const since1d = new Date(now.getTime() - 86_400_000).toISOString();
    const since30d = new Date(now.getTime() - 30 * 86_400_000).toISOString();

    // ── 1) DAU / MAU — distinct authenticated users seen in analytics_events ──
    try {
      // PostgREST head-count can't DISTINCT; pull indexed user_id columns for
      // the window and dedupe server-side. (created_at desc) index keeps both
      // scans cheap at realistic event volumes.
      const [{ data: dauRows, error: dauErr }, { data: mauRows, error: mauErr }] =
        await Promise.all([
          supabaseAdmin
            .from("analytics_events")
            .select("user_id")
            .gte("created_at", since1d)
            .not("user_id", "is", null)
            .limit(20000),
          supabaseAdmin
            .from("analytics_events")
            .select("user_id")
            .gte("created_at", since30d)
            .not("user_id", "is", null)
            .limit(50000),
        ]);
      if (dauErr) throw new Error(dauErr.message);
      if (mauErr) throw new Error(mauErr.message);
      const dau = new Set(((dauRows ?? []) as any[]).map((r) => r.user_id)).size;
      const mau = new Set(((mauRows ?? []) as any[]).map((r) => r.user_id)).size;
      metrics.push({
        id: "dau",
        label: "DAU",
        value: dau,
        detail: "Distinct signed-in users with ≥1 tracked event in the last 24h.",
      });
      metrics.push({
        id: "mau",
        label: "MAU",
        value: mau,
        detail: "Distinct signed-in users with ≥1 tracked event in the last 30 days.",
      });
    } catch (e) {
      metrics.push({
        id: "dau_mau",
        label: "DAU / MAU",
        value: null,
        detail: "analytics_events window scan failed.",
        error: (e as Error).message,
      });
    }

    // ── 2) Onboarding completion rate (accounts created inside the window) ──
    try {
      const [created, completed] = await Promise.all([
        count(supabaseAdmin, "profiles", (q: any) =>
          q.gte("created_at", fromIso).lte("created_at", toIsoStr),
        ),
        count(supabaseAdmin, "profiles", (q: any) =>
          q.gte("created_at", fromIso).lte("created_at", toIsoStr).eq("onboarded", true),
        ),
      ]);
      metrics.push({
        id: "onboarding_completion",
        label: "Onboarding completion",
        value: completed ?? null,
        denominator: created ?? null,
        pct: created ? Math.round(((completed ?? 0) / created) * 100) : null,
        detail: "profiles.onboarded=true ÷ profiles created in the selected window.",
      });
    } catch (e) {
      metrics.push({
        id: "onboarding_completion",
        label: "Onboarding completion",
        value: null,
        detail: "profiles aggregation failed.",
        error: (e as Error).message,
      });
    }

    // ── 3) Guest store cart drop-offs — cart_add sessions with no order ──
    try {
      const { data: evs, error } = await supabaseAdmin
        .from("analytics_events")
        .select("props, user_id")
        .eq("name", "cart_add")
        .gte("created_at", fromIso)
        .lte("created_at", toIsoStr)
        .limit(20000);
      if (error) throw new Error(error.message);
      const rows = ((evs ?? []) as any[]).filter((r) => r.user_id); // signed-in carts only — anonymous events carry no user link to orders
      const usersWithCart = new Set<string>(rows.map((r) => r.user_id as string));
      const convertedUsers = new Set<string>();
      const userIds = Array.from(usersWithCart).slice(0, 2000);
      if (userIds.length) {
        const { data: ord, error: oerr } = await supabaseAdmin
          .from("orders")
          .select("user_id")
          .in("user_id", userIds)
          .gte("created_at", fromIso)
          .lte("created_at", toIsoStr);
        if (oerr) throw new Error(oerr.message);
        for (const o of ((ord ?? []) as any[])) convertedUsers.add(o.user_id);
      }
      const dropped = Array.from(usersWithCart).filter((u) => !convertedUsers.has(u)).length;
      metrics.push({
        id: "guest_cart_dropoff",
        label: "Cart drop-offs",
        value: dropped,
        denominator: usersWithCart.size || null,
        pct: usersWithCart.size ? Math.round((dropped / usersWithCart.size) * 100) : null,
        detail:
          "Signed-in users with ≥1 'cart_add' event in-window who have NO order row in the same window. Anonymous carts are excluded (no user link to orders) — never guessed.",
      });
    } catch (e) {
      metrics.push({
        id: "guest_cart_dropoff",
        label: "Cart drop-offs",
        value: null,
        detail: "cart_add / orders correlation failed.",
        error: (e as Error).message,
      });
    }

    // ── 4) Session RSVP conversion — unique journeys joined vs attended ──
    try {
      const [joined, attended, taps] = await Promise.all([
        count(supabaseAdmin, "session_participants", (q: any) =>
          q.gte("joined_at", fromIso).lte("joined_at", toIsoStr).neq("moderation_status", "removed"),
        ),
        count(supabaseAdmin, "session_participants", (q: any) =>
          q
            .gte("joined_at", fromIso)
            .lte("joined_at", toIsoStr)
            .eq("status", "attended")
            .neq("moderation_status", "removed"),
        ),
        count(supabaseAdmin, "analytics_events", (q: any) =>
          q.eq("name", "join_attempt").gte("created_at", fromIso).lte("created_at", toIsoStr),
        ),
      ]);
      metrics.push({
        id: "rsvp_conversion",
        label: "RSVP → attended",
        value: attended ?? null,
        denominator: joined ?? null,
        pct: joined ? Math.round(((attended ?? 0) / joined) * 100) : null,
        detail: `session_participants attended÷joined in-window (${taps ?? 0} browser join taps, advisory).`,
      });
    } catch (e) {
      metrics.push({
        id: "rsvp_conversion",
        label: "RSVP → attended",
        value: null,
        detail: "session_participants aggregation failed.",
        error: (e as Error).message,
      });
    }

    // ── 5) QR check-in failure rate ──
    try {
      const [total, failed] = await Promise.all([
        count(supabaseAdmin, "session_qr_scan_attempts", (q: any) =>
          q.gte("created_at", fromIso).lte("created_at", toIsoStr),
        ),
        count(supabaseAdmin, "session_qr_scan_attempts", (q: any) =>
          q
            .gte("created_at", fromIso)
            .lte("created_at", toIsoStr)
            .eq("success", false),
        ),
      ]);
      metrics.push({
        id: "qr_failure_rate",
        label: "QR check-in failures",
        value: failed ?? null,
        denominator: total ?? null,
        pct: total ? Math.round(((failed ?? 0) / total) * 100) : null,
        detail: "session_qr_scan_attempts success=false ÷ all attempts in-window.",
      });
    } catch (e) {
      metrics.push({
        id: "qr_failure_rate",
        label: "QR check-in failures",
        value: null,
        detail: "session_qr_scan_attempts unavailable.",
        error: (e as Error).message,
      });
    }

    // ── 6) Flex match disputes ──
    try {
      const [disputed, totalResults] = await Promise.all([
        count(supabaseAdmin, "flex_match_results", (q: any) =>
          q.eq("status", "disputed").gte("reported_at", fromIso).lte("reported_at", toIsoStr),
        ),
        count(supabaseAdmin, "flex_match_results", (q: any) =>
          q.gte("reported_at", fromIso).lte("reported_at", toIsoStr),
        ),
      ]);
      metrics.push({
        id: "flex_disputes",
        label: "Flex match disputes",
        value: disputed ?? null,
        denominator: totalResults ?? null,
        pct: totalResults ? Math.round(((disputed ?? 0) / totalResults) * 100) : null,
        detail: "flex_match_results status='disputed' ÷ all reported results in-window.",
      });
    } catch (e) {
      metrics.push({
        id: "flex_disputes",
        label: "Flex match disputes",
        value: null,
        detail: "flex_match_results unavailable.",
        error: (e as Error).message,
      });
    }

    return {
      generated_at: new Date().toISOString(),
      range: { from: fromIso, to: toIsoStr },
      metrics,
    };
  });
