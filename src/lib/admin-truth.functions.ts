import { applyStablePage, toListPage } from "@/lib/admin-list-page";
import { fetchAllRows } from "@/lib/admin-exact-reads.server";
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
import { hasAdminAuthority } from "@/lib/require-admin.server";
import {
  callAdminAggregate,
  type AdminAggregateClient,
} from "@/lib/admin-aggregates.server";

// 021 T029 — exact account totals from `admin_account_truth` (migration 20261017091000).
type AccountTruth = {
  total_in_window: number;
  accounts_created: number;
  onboarding_complete: number;
  observed_onboarding_users: number;
  unclassified_in_window: number;
  recent: Array<{
    id: string;
    display_name: string | null;
    username: string | null;
    onboarded: boolean;
    created_at: string;
    updated_at: string;
    observed_event: boolean;
  }>;
};

async function assertAdmin(userId: string, surface: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error("Role check failed");
  const roles = (data ?? []).map((r: any) => r.role);
  if (!hasAdminAuthority(roles)) {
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
    z
      .object({
        surface: z.string().min(1).max(200),
        action: z.string().min(1).max(80),
        metadata: z.record(z.any()).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roleRows } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const roles = (roleRows ?? []).map((r: any) => r.role);
    if (hasAdminAuthority(roles)) return { logged: false, reason: "is_admin" };
    try {
      await supabaseAdmin.from("admin_audit_log").insert({
        actor_id: userId,
        action: data.action,
        resource_type: "admin_dashboard",
        resource_id: data.surface,
        metadata: { ...(data.metadata ?? {}), roles, at: new Date().toISOString() },
      } as any);
    } catch {
      /* swallow */
    }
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
  .inputValidator(
    (d: { from?: string | null; to?: string | null; includeInternalTest?: boolean }) =>
      RangeInput.extend({ includeInternalTest: z.boolean().optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "accounts_truth");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const includeInternalTest = !!data.includeInternalTest;
    const fromIso = data.from ? new Date(data.from).toISOString() : null;
    const toIso = data.to ? new Date(new Date(data.to).getTime() + 86_399_000).toISOString() : null;

    // 021 T029 / FR-015: one exact server aggregate. The cohort, its onboarding split and the
    // observed-event count come from SQL over the whole window, so no 5000-profile, 1000-row
    // classification or 10000-event cap can truncate a total. `real` only unless the toggle is on.
    const truth = await callAdminAggregate<AccountTruth>(
      supabaseAdmin as unknown as AdminAggregateClient,
      "admin_account_truth",
      {
        p_actor: userId,
        p_from: fromIso,
        p_to: toIso,
        p_include_internal: includeInternalTest,
        p_recent_limit: 100,
      },
    );

    const accountsCreated = truth.accounts_created;
    const onboardingComplete = truth.onboarding_complete;
    const stillOnboarding = accountsCreated - onboardingComplete;
    const observedEvents = truth.observed_onboarding_users;
    const telemetryGap = Math.max(0, onboardingComplete - observedEvents);
    const excludedByClassification = truth.total_in_window - accountsCreated;

    // Recent drill-down rows: safe fields only, display_name first.
    const recent = truth.recent.map((r) => ({
      id: r.id,
      display_name: r.display_name ?? r.username ?? null,
      onboarded: !!r.onboarded,
      created_at: r.created_at,
      updated_at: r.updated_at,
      observed_event: !!r.observed_event,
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
      classification: {
        scope: includeInternalTest ? "all_accounts" : "real_only",
        excluded_by_classification: excludedByClassification,
        // Profiles with no classification row: reported, never deleted or relabelled (PIP 10-07).
        unclassified_in_window: truth.unclassified_in_window,
      },
      recent,
    };
  });

/* ─────────────────────────────────────────────────────────────────────
 * JOIN FUNNEL TRUTH
 * Unique journey key = (user_id, session_id) from `session_participants`
 * — a persisted record, NOT a browser tap. Repeated browser `join_attempt`
 * events cannot inflate: we key on the participant row, not the event.
 *
 * Free vs Paid is decided by the session's actual fee (`sessions.fee_cents`),
 * NOT by the presence of a `participant_payments` row. A paid-session
 * participant with no payment row is a "paid, payment not started" case
 * — a real friction signal, not a free journey.
 *
 * Payment sub-states (paid flow only):
 *   not_started = no participant_payments row
 *   pending     = row.status ∈ { pending, reupload_requested }
 *   approved    = row.status = approved
 *   rejected    = row.status = rejected
 *
 * Attendance canonical field = `session_participants.attended_at` (written
 * by the QR / manual check-in mutation, corroborated by
 * `attendance_audit_log.new_status = 'attended'`). `status = 'attended'`
 * alone (without attended_at) is treated as attended for legacy rows.
 * ────────────────────────────────────────────────────────────────── */
export const getAdminJoinFunnelTruth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { from?: string | null; to?: string | null }) => RangeInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "join_funnel_truth");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const fromIso = data.from ? new Date(data.from).toISOString() : null;
    const toIso = data.to ? new Date(new Date(data.to).getTime() + 86_399_000).toISOString() : null;

    // 021 T029 / FR-015: the funnel is a count of distinct journeys, so a 20k sample made every
    // stage wrong once the table grew past it. Read every row; `id` breaks joined_at ties.
    const buildParticipantsQ = () => {
      let q = supabaseAdmin
        .from("session_participants")
        .select("session_id, user_id, status, joined_at, confirmed_at, attended_at")
        .neq("moderation_status", "removed")
        .order("joined_at", { ascending: false })
        .order("id", { ascending: false });
      if (fromIso) q = q.gte("joined_at", fromIso);
      if (toIso) q = q.lte("joined_at", toIso);
      return q;
    };
    const { rows: participants, complete: participantsComplete } = await fetchAllRows<any>(buildParticipantsQ);
    if (!participantsComplete) {
      throw new Error("Join funnel exceeded the exact-read ceiling; refusing a partial funnel.");
    }
    const parts = participants;

    const key = (r: any) => `${r.user_id}::${r.session_id}`;
    const rosterStatuses = new Set(["joined", "waitlist", "attended"]);
    const uniqueMap = new Map<string, any>();
    for (const r of parts) {
      const k = key(r);
      const cur = uniqueMap.get(k);
      const rank = (row: any) =>
        (row.attended_at || row.status === "attended" ? 4 : 0) +
        (row.confirmed_at ? 2 : 0) +
        (row.status === "joined" ? 1 : 0);
      if (!cur || rank(r) > rank(cur)) uniqueMap.set(k, r);
    }
    const unique = Array.from(uniqueMap.values());

    // Fee lookup drives Free vs Paid.
    const sessionIds = Array.from(new Set(unique.map((r) => r.session_id)));
    const feeMap = new Map<string, { fee_cents: number; payment_required: boolean }>();
    if (sessionIds.length) {
      const { data: sess, error: sessionError } = await supabaseAdmin
        .from("sessions")
        .select("id, fee_cents")
        .in("id", sessionIds);
      if (sessionError || !sess || sess.length !== sessionIds.length) {
        throw new Error("Join funnel data is temporarily unavailable.");
      }
      for (const s of (sess ?? []) as any[]) {
        const fee = Number(s.fee_cents ?? 0);
        feeMap.set(s.id, { fee_cents: fee, payment_required: fee > 0 });
      }
    }

    // Newest payment status per (user, session).
    const paymentStatus = new Map<string, "pending" | "approved" | "rejected">();
    if (sessionIds.length) {
      const { data: pays, error: paymentError } = await supabaseAdmin
        .from("participant_payments")
        .select("session_id, user_id, status, created_at")
        .in("session_id", sessionIds)
        .order("created_at", { ascending: false });
      if (paymentError || !pays) {
        throw new Error("Join funnel data is temporarily unavailable.");
      }
      for (const p of (pays ?? []) as any[]) {
        const k = `${p.user_id}::${p.session_id}`;
        if (paymentStatus.has(k)) continue;
        if (p.status === "approved") paymentStatus.set(k, "approved");
        else if (p.status === "rejected") paymentStatus.set(k, "rejected");
        else paymentStatus.set(k, "pending"); // pending | reupload_requested
      }
    }

    // Advisory-only browser telemetry.
    let browserJoinTaps: number | null = 0;
    {
      let ev = supabaseAdmin
        .from("analytics_events")
        .select("id", { count: "exact", head: true })
        .eq("name", "join_attempt");
      if (fromIso) ev = ev.gte("created_at", fromIso);
      if (toIso) ev = ev.lte("created_at", toIso);
      const { count, error } = await ev;
      browserJoinTaps = error ? null : (count ?? 0);
    }

    // Attendance-audit corroboration (evidence, not canonical).
    let attendanceAuditCheckins: number | null = 0;
    {
      let a = supabaseAdmin
        .from("attendance_audit_log")
        .select("id", { count: "exact", head: true })
        .eq("new_status", "attended");
      if (fromIso) a = a.gte("created_at", fromIso);
      if (toIso) a = a.lte("created_at", toIso);
      const { count, error } = await a;
      attendanceAuditCheckins = error ? null : (count ?? 0);
    }

    const isPaid = (r: any) => !!feeMap.get(r.session_id)?.payment_required;
    const isAttended = (r: any) => !!r.attended_at || r.status === "attended";

    const free = unique.filter((r) => !isPaid(r));
    const paid = unique.filter((r) => isPaid(r));

    const paidWith = (state: "not_started" | "pending" | "approved" | "rejected") =>
      paid.filter((r) => {
        const s = paymentStatus.get(key(r));
        if (state === "not_started") return !s;
        return s === state;
      }).length;

    return {
      generated_at: new Date().toISOString(),
      range: { from: fromIso, to: toIso },
      totals: {
        raw_participant_rows: parts.length,
        unique_journeys: unique.length,
        sessions_in_scope: sessionIds.length,
      },
      all: {
        participant_record: unique.length,
        on_roster_or_waitlist: unique.filter((r) => rosterStatuses.has(r.status)).length,
        attended: unique.filter(isAttended).length,
      },
      free: {
        participant_record: free.length,
        on_roster_or_waitlist: free.filter((r) => rosterStatuses.has(r.status)).length,
        attended: free.filter(isAttended).length,
      },
      paid: {
        participant_record: paid.length,
        on_roster_or_waitlist: paid.filter((r) => rosterStatuses.has(r.status)).length,
        payment_not_started: paidWith("not_started"),
        payment_pending: paidWith("pending"),
        payment_approved: paidWith("approved"),
        payment_rejected: paidWith("rejected"),
        attended: paid.filter(isAttended).length,
      },
      supporting: {
        browser_join_taps: browserJoinTaps,
        attendance_audit_checkins: attendanceAuditCheckins,
        note: "Browser taps are advisory telemetry only. Participant records are the real join journey. Canonical attendance = session_participants.attended_at; attendance_audit_log corroborates.",
      },
    };
  });

/* ─────────────────────────────────────────────────────────────────────
 * ERROR OCCURRENCES DRILLDOWN
 * ────────────────────────────────────────────────────────────────── */
export const getErrorOccurrences = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      dedupe_key: string;
      limit?: number;
      offset?: number;
      route?: string;
      source?: string;
      from?: string;
      to?: string;
      sort?: "occurred_desc" | "occurred_asc";
    }) =>
      z
        .object({
          dedupe_key: z.string().min(1).max(400),
          limit: z.number().int().min(1).max(200).optional(),
          offset: z.number().int().min(0).optional(),
          route: z.string().max(300).optional(),
          source: z.string().max(120).optional(),
          from: z.string().optional(),
          to: z.string().optional(),
          sort: z.enum(["occurred_desc", "occurred_asc"]).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "error_occurrences");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let q = supabaseAdmin
      .from("client_error_occurrences")
      .select(
        "id, user_id, browser_instance_hash, route, source, message, user_agent_summary, context, occurred_at",
        { count: "exact" },
      )
      .eq("dedupe_key", data.dedupe_key);
    if (data.route) q = q.ilike("route", `%${data.route}%`);
    if (data.source) q = q.eq("source", data.source);
    if (data.from) q = q.gte("occurred_at", data.from);
    if (data.to) q = q.lte("occurred_at", data.to);
    // 021 T030: the total is the exact count of this filter, not the length of the page.
    const offset = data.offset ?? 0;
    const limit = data.limit ?? 100;
    const occurrences = toListPage(
      await applyStablePage(q, {
        column: "occurred_at",
        offset,
        limit,
        ascending: data.sort === "occurred_asc",
      }),
      { offset, limit },
    );
    const rows = occurrences.rows as any[];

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
      total: occurrences.total,
      offset,
      limit,
      affected_users: affectedUsers,
      anonymous_instances: anonymousInstances,
      rows: rows.map((r) => ({
        id: r.id,
        who: r.user_id
          ? { kind: "user", label: nameMap.get(r.user_id) ?? r.user_id.slice(0, 8) }
          : {
              kind: "anon",
              label: `browser-${(r.browser_instance_hash ?? "unknown").slice(0, 8)}`,
            },
        route: r.route,
        source: r.source,
        message: r.message,
        user_agent_summary: r.user_agent_summary,
        context: r.context,
        occurred_at: r.occurred_at,
      })),
    };
  });

/* ─────────────────────────────────────────────────────────────────────
 * ERROR PIPELINE HEALTH — prune runs + guest ingest drops
 * ────────────────────────────────────────────────────────────────── */
export const getErrorPipelineHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).parse(d ?? {}))
  .handler(async ({ context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "error_pipeline_health");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [runs, dropsAll, dropsTop] = await Promise.all([
      supabaseAdmin
        .from("client_error_prune_runs")
        .select("id, ran_at, deleted_count, triggered_by")
        .order("ran_at", { ascending: false })
        .limit(10),
      supabaseAdmin.from("client_error_ingest_drops").select("reason, drop_count"),
      supabaseAdmin
        .from("client_error_ingest_drops")
        .select("reason, dedupe_key, drop_count, first_dropped_at, last_dropped_at")
        .order("last_dropped_at", { ascending: false })
        .limit(25),
    ]);

    const totals: Record<string, number> = {};
    let grand = 0;
    for (const r of (dropsAll.data ?? []) as any[]) {
      totals[r.reason] = (totals[r.reason] ?? 0) + (r.drop_count ?? 0);
      grand += r.drop_count ?? 0;
    }

    return {
      generated_at: new Date().toISOString(),
      last_prune_runs: (runs.data ?? []) as Array<{
        id: string;
        ran_at: string;
        deleted_count: number;
        triggered_by: string;
      }>,
      drop_totals: totals,
      drop_total_count: grand,
      recent_drops: (dropsTop.data ?? []) as Array<{
        reason: string;
        dedupe_key: string;
        drop_count: number;
        first_dropped_at: string;
        last_dropped_at: string;
      }>,
    };
  });

export const runErrorPipelineVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { label?: string }) =>
    z
      .object({
        label: z
          .string()
          .min(3)
          .max(40)
          .regex(/^[a-zA-Z0-9-]+$/)
          .optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "error_pipeline_verify");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const label = data.label ?? `verify-${Date.now().toString(36)}`;
    const { data: res, error } = await supabaseAdmin.rpc("verify_error_pipeline", {
      _label: label,
    } as never);
    if (error) throw new Error(error.message);
    return res as { label: string; inserted: number; deleted: number; verified_at: string };
  });

/**
 * Spec036 FR036-35: all-user wizard telemetry for the ADMIN onboarding page.
 *
 * analytics_events SELECT RLS deliberately scopes authenticated browsers to
 * their *own* event rows. The previous admin.analytics.tsx used that browser
 * client and therefore displayed zero steps even when many players completed
 * onboarding. Do NOT relax RLS or grant broad browser SELECT.
 *
 * Admin auth is checked on every server request, then the server-owned client
 * reads the full, stable-ordered event stream. Only the metadata the funnel
 * actually uses is returned (step, sport, version and ephemeral event-session
 * key); freeform props are never sent to the admin browser or exported.
 */
export const getAdminOnboardingEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "onboarding_analytics_events");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const names = [
      "onboarding_step_viewed",
      "onboarding_sport_selected",
      "onboarding_sport_deselected",
      "onboarding_sports_shown",
      "onboarding_completed",
    ];
    const buildQuery = () => supabaseAdmin
      .from("analytics_events")
      .select("name, props, user_id, created_at")
      .in("name", names)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    const { rows, complete } = await fetchAllRows<{
      name: string;
      props: Record<string, unknown> | null;
      user_id: string | null;
      created_at: string;
    }>(buildQuery, 1000, 100_000);
    if (!complete) {
      throw new Error("Onboarding event count exceeds safe exact-read limit; use a server aggregate.");
    }

    const safeProps = (raw: unknown): Record<string, string | number> => {
      const p = raw && typeof raw === "object" && !Array.isArray(raw)
        ? raw as Record<string, unknown> : {};
      const out: Record<string, string | number> = {};
      for (const key of ["step", "sport", "session_id", "onboarding_version", "version"]) {
        const v = p[key];
        if (typeof v === "string" && v.length <= 120) out[key] = v;
        else if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
      }
      return out;
    };
    return {
      rows: rows.map((row) => ({
        name: row.name,
        props: safeProps(row.props),
        user_id: row.user_id,
        created_at: row.created_at,
      })),
      total: rows.length,
      generated_at: new Date().toISOString(),
      source: "admin_authorized_analytics_events" as const,
      complete: true as const,
    };
  });
