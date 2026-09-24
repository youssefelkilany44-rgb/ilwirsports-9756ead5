/**
 * Live Player Pulse + Growth Atlas server data seams.
 *
 * All handlers assert staff role before touching data. No fake events. Data
 * is composed exclusively from EXISTING tables. Eligible-real-player
 * predicate is applied by default: `account_classifications.account_kind = 'real'`.
 * Internal / test / needs_classification / orphaned (no classification row)
 * accounts are excluded unless the caller explicitly passes
 * `includeInternalTest = true` AND is authorized staff.
 *
 * Slice 3 semantic truth rules enforced here:
 *  - Onboarding completion uses immutable `profiles.onboarded_at` only.
 *  - First session join / first attendance are per-player earliest ever;
 *    ongoing later activity is labelled distinctly.
 *  - "Player requested support" requires a player-authored support message.
 *    Staff-created empty threads are excluded.
 *  - Payment attention uses `payment_audit_logs` transition rows; a
 *    persistently pending row cannot re-emit as a fresh event every poll.
 *  - Every event carries a stable id derived from the source row +
 *    timestamp so 30s polling does not duplicate.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

function throwOnQueryError(result: { error: unknown }, label: string): void {
  if (result.error) throw new Error(`${label} could not be loaded.`);
}

type StaffRole = "admin" | "moderator" | "store_manager" | "tournament_manager";
const STAFF_ALL: readonly StaffRole[] = [
  "admin",
  "moderator",
  "store_manager",
  "tournament_manager",
];

async function assertStaffRole(
  supabase: any,
  userId: string,
  allowed: readonly StaffRole[] = STAFF_ALL,
): Promise<StaffRole> {
  for (const role of allowed) {
    const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
    if (error) throw new Error("Role check failed.");
    if (data) return role;
  }
  throw new Error("Forbidden");
}

const ONLINE_NOW_MS = 5 * 60 * 1000; // 5-minute heartbeat threshold

export type PulseEvent = {
  id: string;
  ts: string;
  source: string;
  action: string;
  user_id: string;
  display_name: string | null;
  username: string | null;
  city: string | null;
  entity_href?: string | null;
  entity_label?: string | null;
  severity?: "info" | "warn" | "urgent";
};

export type PulseSummary = {
  onlineNow: number;
  active7d: number;
  newToday: number;
  new7d: number;
  onboardingCompletedToday: number;
  legacyOnboardedUnknownAt: number;
  firstAttendanceToday: number;
  openSupport: number;
  pendingPaymentsAggregate: number;
  urgentSafety: number;
  scope: "real_only" | "all_accounts";
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  freshness: "polling_30s" | "manual";
};

export const getLivePlayerPulse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { includeInternalTest?: boolean; limit?: number; windowHours?: number }) =>
    z
      .object({
        includeInternalTest: z.boolean().optional(),
        limit: z.number().int().min(1).max(200).optional(),
        windowHours: z.number().int().min(1).max(72).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context;
    const role = await assertStaffRole(supabase, actorId);
    const canSeeReports = role === "admin" || role === "moderator";
    const canSeePayments = role === "admin" || role === "moderator";
    const includeInternalTest = !!data.includeInternalTest;
    const limit = data.limit ?? 60;
    const windowHours = data.windowHours ?? 24;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const now = Date.now();
    const online = new Date(now - ONLINE_NOW_MS).toISOString();
    const dayStart = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    const d7 = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    const windowStart = new Date(now - windowHours * 60 * 60 * 1000).toISOString();
    const windowEnd = new Date(now).toISOString();

    const [classRes, presRes, newRes, ondoneRes, joinsRes, attRes, threadsRes, supMsgRes, susRes] =
      await Promise.all([
        supabaseAdmin.from("account_classifications").select("user_id, account_kind").limit(50000),
        supabaseAdmin
          .from("user_presence")
          .select("user_id, last_seen_at")
          .gte("last_seen_at", d7)
          .limit(50000),
        supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, city, created_at, onboarded")
          .gte("created_at", windowStart)
          .order("created_at", { ascending: false })
          .limit(limit),
        // Onboarding-completed events come from the immutable onboarded_at
        // timestamp. Profiles with onboarded_at IS NULL (legacy pre-trigger)
        // never emit a pulse event and are labelled elsewhere as
        // "Completion time unavailable for legacy profile".
        supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, city, onboarded_at")
          .not("onboarded_at", "is", null)
          .gte("onboarded_at", windowStart)
          .order("onboarded_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("session_participants")
          .select("user_id, session_id, joined_at, status")
          .gte("joined_at", windowStart)
          .order("joined_at", { ascending: false })
          .limit(limit * 2),
        supabaseAdmin
          .from("session_participants")
          .select("user_id, session_id, attended_at")
          .not("attended_at", "is", null)
          .gte("attended_at", windowStart)
          .order("attended_at", { ascending: false })
          .limit(limit * 2),
        supabaseAdmin
          .from("support_threads")
          .select("id, user_id, status, admin_unread_count")
          .limit(50000),
        // Player-authored support messages in window. Staff-created empty
        // support shells never appear because they have no player message.
        supabaseAdmin
          .from("support_messages")
          .select("id, thread_id, sender_id, sender_role, created_at")
          .gte("created_at", windowStart)
          .order("created_at", { ascending: true })
          .limit(limit * 4),
        supabaseAdmin
          .from("user_suspensions")
          .select("id, user_id, reason, suspended_at, lifted_at")
          .gte("suspended_at", windowStart)
          .order("suspended_at", { ascending: false })
          .limit(limit),
      ]);

    throwOnQueryError(classRes, "classifications");
    throwOnQueryError(presRes, "presence");
    throwOnQueryError(newRes, "new profiles");
    throwOnQueryError(ondoneRes, "onboarding");
    throwOnQueryError(joinsRes, "joins");
    throwOnQueryError(attRes, "attendance");
    throwOnQueryError(threadsRes, "support threads");
    throwOnQueryError(supMsgRes, "support messages");
    throwOnQueryError(susRes, "suspensions");

    const kindByUser = new Map<string, string>(
      ((classRes as any).data ?? []).map((r: any) => [r.user_id, r.account_kind]),
    );
    const eligible = (uid: string | null | undefined) => {
      if (!uid) return false;
      if (includeInternalTest) return true;
      return kindByUser.get(uid) === "real";
    };

    // Presence counts (real predicate).
    const presenceRows = presRes.data ?? [];
    let onlineNow = 0;
    let active7d = 0;
    for (const p of presenceRows as any[]) {
      if (!eligible(p.user_id)) continue;
      active7d++;
      if (p.last_seen_at && p.last_seen_at >= online) onlineNow++;
    }

    const threadsById = new Map<string, any>(
      ((threadsRes.data ?? []) as any[]).map((t) => [t.id, t]),
    );

    // Enrich profile-less rows with lightweight identity lookup.
    const idsNeedingProfile = new Set<string>();
    for (const r of (joinsRes.data ?? []) as any[])
      if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);
    for (const r of (attRes.data ?? []) as any[])
      if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);
    for (const t of (threadsRes.data ?? []) as any[])
      if (eligible(t.user_id)) idsNeedingProfile.add(t.user_id);
    for (const r of (susRes.data ?? []) as any[])
      if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);

    // First-ever join / attendance: for each user seen in the window, look up
    // their earliest join/attendance across all history and only mark it as
    // "first" when it falls inside the window. Ongoing later activity gets a
    // distinct non-first label.
    const joinUserIds = Array.from(
      new Set(((joinsRes.data ?? []) as any[]).map((r) => r.user_id).filter(Boolean)),
    );
    const attUserIds = Array.from(
      new Set(((attRes.data ?? []) as any[]).map((r) => r.user_id).filter(Boolean)),
    );
    const firstJoinByUser = new Map<string, string>();
    const firstAttByUser = new Map<string, string>();
    if (joinUserIds.length > 0) {
      const { data: firsts, error: firstsError } = await supabaseAdmin
        .from("session_participants")
        .select("user_id, joined_at")
        .in("user_id", joinUserIds)
        .order("joined_at", { ascending: true });
      throwOnQueryError({ error: firstsError }, "first joins");
      for (const r of (firsts ?? []) as any[]) {
        if (!firstJoinByUser.has(r.user_id) && r.joined_at) {
          firstJoinByUser.set(r.user_id, r.joined_at);
        }
      }
    }
    if (attUserIds.length > 0) {
      const { data: firsts, error: firstsError } = await supabaseAdmin
        .from("session_participants")
        .select("user_id, attended_at")
        .in("user_id", attUserIds)
        .not("attended_at", "is", null)
        .order("attended_at", { ascending: true });
      throwOnQueryError({ error: firstsError }, "first attendance");
      for (const r of (firsts ?? []) as any[]) {
        if (!firstAttByUser.has(r.user_id) && r.attended_at) {
          firstAttByUser.set(r.user_id, r.attended_at);
        }
      }
    }

    const idsArr = Array.from(idsNeedingProfile);
    const profileMap = new Map<
      string,
      { display_name: string | null; username: string | null; city: string | null }
    >();
    if (idsArr.length > 0) {
      const { data: profs, error: profsError } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, username, city")
        .in("id", idsArr);
      throwOnQueryError({ error: profsError }, "profile enrichment");
      for (const p of (profs ?? []) as any[]) {
        profileMap.set(p.id, { display_name: p.display_name, username: p.username, city: p.city });
      }
    }

    // Reports (admin/mod only).
    let reportsRes: any = { data: [] };
    if (canSeeReports) {
      reportsRes = await supabaseAdmin
        .from("reports")
        .select(
          "id, reported_user_id:target_id, reporter_id, reason, created_at, status, target_type",
        )
        .gte("created_at", windowStart)
        .order("created_at", { ascending: false })
        .limit(limit);
      throwOnQueryError(reportsRes, "reports");
      const extraIds: string[] = [];
      for (const r of (reportsRes.data ?? []) as any[]) {
        if (
          r.target_type === "user" &&
          r.reported_user_id &&
          eligible(r.reported_user_id) &&
          !profileMap.has(r.reported_user_id)
        ) {
          extraIds.push(r.reported_user_id);
        }
      }
      if (extraIds.length > 0) {
        const { data: extra, error: extraError } = await supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, city")
          .in("id", extraIds);
        throwOnQueryError({ error: extraError }, "report profile enrichment");
        for (const p of (extra ?? []) as any[])
          profileMap.set(p.id, {
            display_name: p.display_name,
            username: p.username,
            city: p.city,
          });
      }
    }

    // Payment attention: real transitions come from payment_audit_logs. Never
    // emit "attention" from a static pending row — that would repeat every
    // 30s poll. Aggregate pending count is kept as a separate metric.
    let paymentAudits: any[] = [];
    let pendingPaymentsAggregate = 0;
    if (canSeePayments) {
      const [
        { data: audits, error: auditsError },
        { count: pendingCount, error: pendingCountError },
      ] = await Promise.all([
        supabaseAdmin
          .from("payment_audit_logs")
          .select(
            "id, payment_id, session_id, actor_id, action, previous_status, new_status, created_at",
          )
          .gte("created_at", windowStart)
          .order("created_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("participant_payments")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
      ]);
      throwOnQueryError({ error: auditsError }, "payment audits");
      throwOnQueryError({ error: pendingCountError }, "pending payment count");
      paymentAudits = audits ?? [];
      pendingPaymentsAggregate = pendingCount ?? 0;

      const paymentIds = Array.from(
        new Set(paymentAudits.map((r) => r.payment_id).filter(Boolean)),
      );
      const paymentOwnerById = new Map<string, { user_id: string; session_id: string | null }>();
      if (paymentIds.length > 0) {
        const { data: pays, error: paysError } = await supabaseAdmin
          .from("participant_payments")
          .select("id, user_id, session_id")
          .in("id", paymentIds);
        throwOnQueryError({ error: paysError }, "payment owners");
        for (const p of (pays ?? []) as any[]) {
          paymentOwnerById.set(p.id, { user_id: p.user_id, session_id: p.session_id });
        }
      }
      // Attach owner + queue profile lookups.
      for (const r of paymentAudits) {
        const owner = paymentOwnerById.get(r.payment_id);
        r.__owner = owner ?? null;
        if (owner?.user_id && eligible(owner.user_id) && !profileMap.has(owner.user_id)) {
          idsArr.push(owner.user_id);
        }
      }
      const missing = idsArr.filter((x) => !profileMap.has(x));
      if (missing.length > 0) {
        const { data: extra, error: extraError } = await supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, city")
          .in("id", missing);
        throwOnQueryError({ error: extraError }, "payment profile enrichment");
        for (const p of (extra ?? []) as any[])
          profileMap.set(p.id, {
            display_name: p.display_name,
            username: p.username,
            city: p.city,
          });
      }
    }

    const events: PulseEvent[] = [];
    const push = (ev: PulseEvent) => {
      if (!eligible(ev.user_id)) return;
      events.push(ev);
    };

    // Account created + onboarding closure requests.
    let newToday = 0;
    for (const p of (newRes.data ?? []) as any[]) {
      const profile = { display_name: p.display_name, username: p.username, city: p.city };
      if (eligible(p.id) && p.created_at >= dayStart) newToday++;
      push({
        id: `newprof:${p.id}`,
        ts: p.created_at,
        source: "profiles.created_at",
        action: "Account created",
        user_id: p.id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        severity: "info",
      });
      // Account closure requests moved to profiles_private.deletion_requested_at
      // and are emitted from a separate rail; nothing to push here.
    }

    // Onboarding completed — immutable source, per-player one-shot.
    let onboardingCompletedToday = 0;
    for (const p of (ondoneRes.data ?? []) as any[]) {
      if (!p.onboarded_at) continue;
      if (eligible(p.id) && p.onboarded_at >= dayStart) onboardingCompletedToday++;
      push({
        id: `onb:${p.id}`,
        ts: p.onboarded_at,
        source: "profiles.onboarded_at",
        action: "Onboarding completed",
        user_id: p.id,
        display_name: p.display_name,
        username: p.username,
        city: p.city,
        severity: "info",
      });
    }

    // Session joins — distinguish first-ever vs ongoing.
    const emittedFirstJoin = new Set<string>();
    for (const r of (joinsRes.data ?? []) as any[]) {
      const profile = profileMap.get(r.user_id) ?? {
        display_name: null,
        username: null,
        city: null,
      };
      const firstTs = firstJoinByUser.get(r.user_id);
      const isFirst = firstTs && r.joined_at === firstTs && !emittedFirstJoin.has(r.user_id);
      if (isFirst) emittedFirstJoin.add(r.user_id);
      push({
        id: isFirst ? `firstjoin:${r.user_id}` : `join:${r.user_id}:${r.session_id}:${r.joined_at}`,
        ts: r.joined_at,
        source: "session_participants.joined_at",
        action: isFirst
          ? "First session joined"
          : r.status === "waitlist"
            ? "Waitlisted for session"
            : "Joined a session",
        user_id: r.user_id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        entity_href: `/sessions/${r.session_id}`,
        entity_label: "session",
        severity: "info",
      });
    }

    // Attendance — distinguish first-ever check-in vs ongoing.
    let firstAttendanceToday = 0;
    const emittedFirstAtt = new Set<string>();
    for (const r of (attRes.data ?? []) as any[]) {
      if (!r.attended_at) continue;
      const firstTs = firstAttByUser.get(r.user_id);
      const isFirst = firstTs && r.attended_at === firstTs && !emittedFirstAtt.has(r.user_id);
      if (isFirst) emittedFirstAtt.add(r.user_id);
      if (isFirst && eligible(r.user_id) && r.attended_at >= dayStart) firstAttendanceToday++;
      const profile = profileMap.get(r.user_id) ?? {
        display_name: null,
        username: null,
        city: null,
      };
      push({
        id: isFirst ? `firstatt:${r.user_id}` : `att:${r.user_id}:${r.session_id}:${r.attended_at}`,
        ts: r.attended_at,
        source: "session_participants.attended_at",
        action: isFirst ? "First attendance (confirmed)" : "Checked in to a session",
        user_id: r.user_id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        entity_href: `/sessions/${r.session_id}`,
        entity_label: "session",
        severity: "info",
      });
    }

    // Support — only player-authored messages, first per thread in window.
    // Staff replies and empty staff-created shells never appear here.
    let openSupport = 0;
    const seenSupportThread = new Set<string>();
    for (const m of (supMsgRes.data ?? []) as any[]) {
      const thread = threadsById.get(m.thread_id);
      if (!thread) continue;
      const isPlayerAuthored = m.sender_id === thread.user_id;
      if (!isPlayerAuthored) continue;
      if (seenSupportThread.has(m.thread_id)) continue;
      seenSupportThread.add(m.thread_id);
      const profile = profileMap.get(thread.user_id) ?? {
        display_name: null,
        username: null,
        city: null,
      };
      push({
        id: `sup:${m.thread_id}:${m.id}`,
        ts: m.created_at,
        source: "support_messages (player-authored)",
        action: "Player requested support",
        user_id: thread.user_id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        severity: thread.admin_unread_count > 0 ? "warn" : "info",
      });
    }
    for (const t of (threadsRes.data ?? []) as any[]) {
      if (t.status === "open" && eligible(t.user_id)) openSupport++;
    }

    // Payment audit transitions (admin/mod only).
    if (canSeePayments) {
      for (const r of paymentAudits) {
        const owner = r.__owner as { user_id: string; session_id: string | null } | null;
        if (!owner?.user_id) continue;
        const profile = profileMap.get(owner.user_id) ?? {
          display_name: null,
          username: null,
          city: null,
        };
        const ns = r.new_status ?? r.action;
        let action = "Payment updated";
        let severity: "info" | "warn" | "urgent" = "info";
        if (ns === "pending" && (r.previous_status == null || r.previous_status === "")) {
          action = "Payment submitted for review";
        } else if (ns === "approved") {
          action = "Payment approved";
        } else if (ns === "rejected") {
          action = "Payment rejected";
          severity = "warn";
        } else if (ns === "reupload_requested") {
          action = "Payment needs attention";
          severity = "warn";
        } else if (ns === "refunded" || r.action === "refund") {
          action = "Refund processed";
        } else if (ns === "pending") {
          action = "Payment needs attention";
          severity = "warn";
        }
        push({
          id: `payaudit:${r.id}`,
          ts: r.created_at,
          source: "payment_audit_logs",
          action,
          user_id: owner.user_id,
          display_name: profile.display_name,
          username: profile.username,
          city: profile.city,
          entity_href: owner.session_id ? `/sessions/${owner.session_id}` : null,
          entity_label: owner.session_id ? "session" : null,
          severity,
        });
      }
    }

    let urgentSafety = 0;
    for (const s of (susRes.data ?? []) as any[]) {
      const profile = profileMap.get(s.user_id) ?? {
        display_name: null,
        username: null,
        city: null,
      };
      push({
        id: `sus:${s.id}`,
        ts: s.suspended_at,
        source: "user_suspensions",
        action: s.lifted_at ? "Suspension lifted" : "Suspension applied",
        user_id: s.user_id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        severity: "urgent",
      });
      if (!s.lifted_at) urgentSafety++;
    }
    if (canSeeReports) {
      for (const r of (reportsRes.data ?? []) as any[]) {
        // Only report events targeting a user carry a valid user_id — other
        // target_types (session, message, thread) don't populate the alias.
        if (r.target_type !== "user" || !r.reported_user_id) continue;
        const profile = profileMap.get(r.reported_user_id) ?? {
          display_name: null,
          username: null,
          city: null,
        };
        push({
          id: `rep:${r.id}`,
          ts: r.created_at,
          source: "reports",
          action: `Report filed (${r.target_type ?? "content"})`,
          user_id: r.reported_user_id,
          display_name: profile.display_name,
          username: profile.username,
          city: profile.city,
          severity: r.status === "open" ? "urgent" : "warn",
        });
        if (r.status === "open") urgentSafety++;
      }
    }

    // Dedupe defence: keep only first occurrence of each stable id.
    const seenId = new Set<string>();
    const unique = events.filter((e) => {
      if (seenId.has(e.id)) return false;
      seenId.add(e.id);
      return true;
    });
    unique.sort((a, b) => (a.ts < b.ts ? 1 : -1));
    const trimmed = unique.slice(0, limit);

    // Legacy profiles marked complete before the onboarded_at trigger existed:
    // they cannot fire a Pulse event (no timestamp), and any UI showing an
    // "onboarding completion time" must label them "Completion time
    // unavailable for legacy profile" instead of guessing a recent time.
    const { count: legacyCount } = await supabaseAdmin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("onboarded", true)
      .is("onboarded_at", null);

    const summary: PulseSummary = {
      onlineNow,
      active7d,
      newToday,
      new7d: (newRes.data ?? []).filter((p: any) => eligible(p.id) && p.created_at >= d7).length,
      onboardingCompletedToday,
      legacyOnboardedUnknownAt: legacyCount ?? 0,
      firstAttendanceToday,
      openSupport,
      pendingPaymentsAggregate,
      urgentSafety,
      scope: includeInternalTest ? "all_accounts" : "real_only",
      generatedAt: new Date().toISOString(),
      windowStart,
      windowEnd,
      freshness: "polling_30s",
    };

    return {
      summary,
      events: trimmed,
      capabilities: {
        canSeeReports,
        canSeePayments,
      },
    };
  });

// -----------------------------------------------------------------------------
// Growth Atlas — city drilldown panel.
// -----------------------------------------------------------------------------

/** Staff-facing Operations Map threshold. Aggregate use only. */
export const PRIVACY_MIN_CITY_COUNT = 3;
/** Screenshot-safe Showcase Mode threshold — never publish below this. */
export const SHOWCASE_MIN_CITY_COUNT = 5;

export const getGrowthAtlasCityDrill = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { city: string; includeInternalTest?: boolean }) =>
    z
      .object({
        city: z.string().min(1).max(120),
        includeInternalTest: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context;
    const role = await assertStaffRole(supabase, actorId);
    const canSeeSupport = role === "admin" || role === "moderator";
    const includeInternalTest = !!data.includeInternalTest;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const now = Date.now();
    const online = new Date(now - ONLINE_NOW_MS).toISOString();
    const d7 = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    const d30 = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    const dayStart = new Date(now - 24 * 60 * 60 * 1000).toISOString();

    const [profRes, classRes, presRes, prefsRes, sportsRes] = await Promise.all([
      // City source is `profiles.city` (free text, user-entered). Rows with
      // NULL/empty city are bucketed as "Location not available" — never
      // silently mapped to an inferred city.
      supabaseAdmin
        .from("profiles")
        .select("id, city, created_at, onboarded")
        .ilike("city", data.city)
        .limit(20000),
      supabaseAdmin.from("account_classifications").select("user_id, account_kind"),
      supabaseAdmin.from("user_presence").select("user_id, last_seen_at").gte("last_seen_at", d7),
      supabaseAdmin.from("user_sport_prefs").select("user_id, favorite_sport_ids"),
      supabaseAdmin.from("sports").select("id, name"),
    ]);

    const kindByUser = new Map<string, string>(
      ((classRes as any).data ?? []).map((r: any) => [r.user_id, r.account_kind]),
    );
    const eligible = (uid: string) => (includeInternalTest ? true : kindByUser.get(uid) === "real");

    const cityRows = (profRes.data ?? []).filter((p: any) => eligible(p.id));
    const ids = new Set(cityRows.map((p: any) => p.id));

    let onlineNow = 0;
    let active7d = 0;
    for (const r of (presRes.data ?? []) as any[]) {
      if (!ids.has(r.user_id)) continue;
      active7d++;
      if (r.last_seen_at >= online) onlineNow++;
    }

    const newToday = cityRows.filter((p: any) => p.created_at >= dayStart).length;
    const new30d = cityRows.filter((p: any) => p.created_at >= d30).length;
    const onboardedCount = cityRows.filter((p: any) => p.onboarded).length;
    const onboardingRate = cityRows.length > 0 ? onboardedCount / cityRows.length : 0;

    const sportsById = new Map<string, string>(
      (sportsRes.data ?? []).map((s: any) => [s.id, s.name]),
    );
    const sportTally: Record<string, number> = {};
    for (const r of (prefsRes.data ?? []) as any[]) {
      if (!ids.has(r.user_id)) continue;
      const first = (r.favorite_sport_ids as any[])?.[0];
      if (!first) continue;
      const name = sportsById.get(first) ?? "—";
      sportTally[name] = (sportTally[name] ?? 0) + 1;
    }
    const topSports = Object.entries(sportTally)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    let openSupport: number | null = null;
    if (canSeeSupport && ids.size > 0) {
      const idsArr = Array.from(ids);
      const { count } = await supabaseAdmin
        .from("support_threads")
        .select("id", { count: "exact", head: true })
        .in("user_id", idsArr)
        .eq("status", "open");
      openSupport = count ?? 0;
    }

    const belowOperationsThreshold = cityRows.length < PRIVACY_MIN_CITY_COUNT;
    const belowShowcaseThreshold = cityRows.length < SHOWCASE_MIN_CITY_COUNT;

    return {
      city: data.city,
      eligibleRealPlayers: cityRows.length,
      onlineNow,
      active7d,
      newToday,
      new30d,
      onboardingRate,
      topSports,
      openSupport,
      belowThreshold: belowOperationsThreshold, // back-compat
      belowOperationsThreshold,
      belowShowcaseThreshold,
      privacyThreshold: PRIVACY_MIN_CITY_COUNT,
      showcaseThreshold: SHOWCASE_MIN_CITY_COUNT,
      generatedAt: new Date().toISOString(),
      scope: includeInternalTest ? "all_accounts" : "real_only",
    };
  });
