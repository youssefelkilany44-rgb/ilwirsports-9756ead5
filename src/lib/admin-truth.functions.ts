/**
 * Admin truth-layer server functions.
 *
 * These are the ONLY correct data sources for the founder-facing admin
 * dashboards. They:
 *   - Run server-side under `requireSupabaseAuth`
 *   - Independently verify the caller has the `admin` role (root /admin
 *     access is not sufficient — the sidebar is still visible to any staff)
 *   - Use the service-role client for reads that RLS would otherwise scope
 *     to the authenticated user (e.g. `analytics_events` only lets you
 *     read your own rows).
 *   - Never write. No synthetic events, no backfill, no repair.
 *
 * If you add a new admin dashboard read, add it here — don't spin up a new
 * client-side Supabase query, and don't call `supabaseAdmin` from module
 * scope. See `.functions.ts` handler-scope rule.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(userId: string, surface: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error("Role check failed");
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.includes("admin")) {
    // Best-effort audit of the unauthorized attempt. Never throw from logging.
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

/**
 * Records an unauthorized attempt to export admin data. Called from the client
 * before a CSV download when the server-side truth read has already denied.
 * Also usable to log attempted recompute actions.
 */
export const logAdminUnauthorizedAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { surface: string; action: string; metadata?: Record<string, unknown> }) =>
    z.object({
      surface: z.string().min(1).max(200),
      action: z.string().min(1).max(80),
      metadata: z.record(z.any()).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roleRows } = await supabaseAdmin
      .from("user_roles").select("role").eq("user_id", userId);
    const roles = (roleRows ?? []).map((r: any) => r.role);
    if (roles.includes("admin")) return { logged: false, reason: "is_admin" };
    try {
      await supabaseAdmin.from("admin_audit_log").insert({
        actor_id: userId,
        action: data.action,
        resource_type: "admin_dashboard",
        resource_id: data.surface,
        metadata: { ...(data.metadata ?? {}), roles, at: new Date().toISOString() },
      } as any);
    } catch { /* swallow */ }
    return { logged: true };
  });

const RangeInput = z.object({
  from: z.string().optional().nullable(),
  to: z.string().optional().nullable(),
});

function rangeMs(from?: string | null, to?: string | null) {
  const fromMs = from ? new Date(from).getTime() : -Infinity;
  const toMs = to ? new Date(to).getTime() + 86_399_000 : Infinity;
  return { fromMs, toMs };
}

/* ─────────────────────────────────────────────────────────────────────
 * ACCOUNTS + ONBOARDING TRUTH
 * Source of truth is `profiles.created_at` / `profiles.onboarded`.
 * `analytics_events` is treated as best-effort coverage telemetry only.
 * ────────────────────────────────────────────────────────────────── */
export const getAdminAccountsTruth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { from?: string | null; to?: string | null }) => RangeInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "accounts_truth");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const fromIso = data.from ? new Date(data.from).toISOString() : null;
    const toIso = data.to
      ? new Date(new Date(data.to).getTime() + 86_399_000).toISOString()
      : null;

    let q = supabaseAdmin
      .from("profiles")
      .select("id, display_name, username, created_at, onboarded, updated_at")
      .order("created_at", { ascending: false });
    if (fromIso) q = q.gte("created_at", fromIso);
    if (toIso) q = q.lte("created_at", toIso);
    const { data: profiles, error } = await q.limit(5000);
    if (error) throw new Error(error.message);
    const rows = (profiles ?? []) as any[];

    const ids = rows.map((r) => r.id);
    // Observed onboarding_completed events for this same user set + window.
    let observedIds = new Set<string>();
    if (ids.length) {
      let e = supabaseAdmin
        .from("analytics_events")
        .select("user_id")
        .eq("name", "onboarding_completed")
        .in("user_id", ids);
      if (fromIso) e = e.gte("created_at", fromIso);
      if (toIso) e = e.lte("created_at", toIso);
      const { data: evs } = await e.limit(10000);
      observedIds = new Set(((evs ?? []) as any[]).map((r) => r.user_id).filter(Boolean));
    }

    const accountsCreated = rows.length;
    const onboardingComplete = rows.filter((r) => r.onboarded).length;
    const stillOnboarding = accountsCreated - onboardingComplete;
    const observedEvents = observedIds.size;
    const telemetryGap = Math.max(0, onboardingComplete - observedEvents);

    // Recent drill-down rows: safe fields only, display_name first.
    const recent = rows.slice(0, 100).map((r) => ({
      id: r.id,
      display_name: r.display_name ?? r.username ?? null,
      onboarded: !!r.onboarded,
      created_at: r.created_at,
      updated_at: r.updated_at,
      observed_event: observedIds.has(r.id),
    }));

    return {
      generated_at: new Date().toISOString(),
      range: { from: fromIso, to: toIso },
      cards: {
        accounts_created: accountsCreated,
        onboarding_complete: onboardingComplete,
        still_onboarding: stillOnboarding,
        observed_event_coverage: observedEvents,
        telemetry_gap: telemetryGap,
      },
      recent,
    };
  });

/* ─────────────────────────────────────────────────────────────────────
 * JOIN FUNNEL TRUTH
 * Unique journey key = (user_id, session_id). Repeated taps cannot inflate.
 * Attendance is confirmed only via `session_participants.attended_at`.
 * ────────────────────────────────────────────────────────────────── */
export const getAdminJoinFunnelTruth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { from?: string | null; to?: string | null }) => RangeInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "join_funnel_truth");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const fromIso = data.from ? new Date(data.from).toISOString() : null;
    const toIso = data.to
      ? new Date(new Date(data.to).getTime() + 86_399_000).toISOString()
      : null;

    let pq = supabaseAdmin
      .from("session_participants")
      .select("session_id, user_id, status, joined_at, confirmed_at, attended_at")
      .neq("moderation_status", "removed")
      .order("joined_at", { ascending: false });
    if (fromIso) pq = pq.gte("joined_at", fromIso);
    if (toIso) pq = pq.lte("joined_at", toIso);
    const { data: participants, error } = await pq.limit(20000);
    if (error) throw new Error(error.message);
    const parts = (participants ?? []) as any[];

    // Unique journey key.
    const key = (r: any) => `${r.user_id}::${r.session_id}`;
    const uniqueMap = new Map<string, any>();
    for (const r of parts) {
      const k = key(r);
      const cur = uniqueMap.get(k);
      // Prefer the row with the strongest lifecycle state.
      // Real session_participants.status enum values: joined | waitlist | attended.
      if (!cur) uniqueMap.set(k, r);
      else {
        const rank = (row: any) =>
          (row.attended_at || row.status === "attended" ? 4 : 0) +
          (row.confirmed_at ? 2 : 0) +
          (row.status === "joined" ? 1 : 0);
        if (rank(r) > rank(cur)) uniqueMap.set(k, r);
      }
    }
    const unique = Array.from(uniqueMap.values());

    // Optional payments enrichment for paid/free split.
    const pairs = unique.map((r) => ({ s: r.session_id, u: r.user_id }));
    const paidKeys = new Set<string>();
    const paidConfirmedKeys = new Set<string>();
    if (pairs.length) {
      const sessionIds = Array.from(new Set(pairs.map((p) => p.s)));
      const { data: pays } = await supabaseAdmin
        .from("participant_payments")
        .select("session_id, user_id, status")
        .in("session_id", sessionIds);
      for (const p of (pays ?? []) as any[]) {
        paidKeys.add(`${p.user_id}::${p.session_id}`);
        if (p.status === "approved") paidConfirmedKeys.add(`${p.user_id}::${p.session_id}`);
      }
    }

    // Real enum values are joined | waitlist | attended. Anyone with one of
    // these statuses has moved past pure "intent" into a real roster state.
    const rosterStatuses = new Set(["joined", "waitlist", "attended"]);
    const stage = {
      join_intent: unique.length,
      join_confirmed_or_waitlist: unique.filter((r) => rosterStatuses.has(r.status)).length,
      payment_pending: unique.filter((r) => paidKeys.has(key(r)) && !paidConfirmedKeys.has(key(r))).length,
      payment_confirmed: unique.filter((r) => paidConfirmedKeys.has(key(r))).length,
      attended: unique.filter((r) => !!r.attended_at || r.status === "attended").length,
    };

    // Free vs paid split (paid = has a participant_payments row for the pair).
    const free = unique.filter((r) => !paidKeys.has(key(r)));
    const paid = unique.filter((r) => paidKeys.has(key(r)));

    return {
      generated_at: new Date().toISOString(),
      range: { from: fromIso, to: toIso },
      totals: {
        raw_participant_rows: parts.length,
        unique_journeys: unique.length,
      },
      all: stage,
      free: {
        join_intent: free.length,
        join_confirmed_or_waitlist: free.filter((r) =>
          ["confirmed", "waitlist"].includes(r.status),
        ).length,
        attended: free.filter((r) => !!r.attended_at).length,
      },
      paid: {
        join_intent: paid.length,
        join_confirmed_or_waitlist: paid.filter((r) =>
          ["confirmed", "waitlist"].includes(r.status),
        ).length,
        payment_pending: paid.filter((r) => !paidConfirmedKeys.has(key(r))).length,
        payment_confirmed: paid.filter((r) => paidConfirmedKeys.has(key(r))).length,
        attended: paid.filter((r) => !!r.attended_at).length,
      },
    };
  });

/* ─────────────────────────────────────────────────────────────────────
 * ERROR OCCURRENCES DRILLDOWN
 * ────────────────────────────────────────────────────────────────── */
export const getErrorOccurrences = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { dedupe_key: string; limit?: number }) =>
    z.object({ dedupe_key: z.string().min(1).max(400), limit: z.number().int().min(1).max(200).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "error_occurrences");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: occ, error } = await supabaseAdmin
      .from("client_error_occurrences")
      .select("id, user_id, browser_instance_hash, route, source, message, user_agent_summary, context, occurred_at")
      .eq("dedupe_key", data.dedupe_key)
      .order("occurred_at", { ascending: false })
      .limit(data.limit ?? 100);
    if (error) throw new Error(error.message);
    const rows = (occ ?? []) as any[];

    // Enrich authenticated users with display_name (display_name first).
    const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
    const nameMap = new Map<string, string>();
    if (userIds.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, username")
        .in("id", userIds);
      for (const p of (profs ?? []) as any[]) {
        nameMap.set(p.id, p.display_name ?? p.username ?? p.id.slice(0, 8));
      }
    }

    const affectedUsers = userIds.length;
    const anonymousInstances = new Set(
      rows.filter((r) => !r.user_id).map((r) => r.browser_instance_hash ?? "unknown"),
    ).size;

    return {
      generated_at: new Date().toISOString(),
      total: rows.length,
      affected_users: affectedUsers,
      anonymous_instances: anonymousInstances,
      rows: rows.map((r) => ({
        id: r.id,
        who: r.user_id
          ? { kind: "user", label: nameMap.get(r.user_id) ?? r.user_id.slice(0, 8) }
          : { kind: "anon", label: `browser-${(r.browser_instance_hash ?? "unknown").slice(0, 8)}` },
        route: r.route,
        source: r.source,
        message: r.message,
        user_agent_summary: r.user_agent_summary,
        context: r.context,
        occurred_at: r.occurred_at,
      })),
    };
  });
