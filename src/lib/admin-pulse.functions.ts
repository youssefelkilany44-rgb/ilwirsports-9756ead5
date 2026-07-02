/**
 * Live Player Pulse + Growth Atlas server data seams.
 *
 * All handlers assert staff role before touching data. No fake events. Data
 * is composed exclusively from EXISTING tables. Eligible-real-player
 * predicate is applied by default: `account_classifications.account_kind = 'real'`.
 * Internal / test / needs_classification / orphaned (no classification row)
 * accounts are excluded unless the caller explicitly passes
 * `includeInternalTest = true` AND is authorized staff.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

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
    const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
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
  firstAttendanceToday: number;
  openSupport: number;
  urgentSafety: number;
  scope: "real_only" | "all_accounts";
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  freshness: "polling_30s" | "manual";
};

/**
 * Real live pulse for the Player Command Center Live tab.
 * Returns aggregate summary + recent events. Refresh model: polling.
 */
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
    const { supabase, userId: actorId } = context as any;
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

    // Eligible-real predicate: build set from account_classifications where real.
    const [classRes, presRes, newRes, ondoneRes, joinsRes, attRes, threadsRes, susRes] =
      await Promise.all([
        supabaseAdmin
          .from("account_classifications")
          .select("user_id, account_kind")
          .limit(50000),
        supabaseAdmin
          .from("user_presence")
          .select("user_id, last_seen_at")
          .gte("last_seen_at", d7)
          .limit(50000),
        supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, city, created_at, onboarded, deletion_requested_at, updated_at")
          .gte("created_at", windowStart)
          .order("created_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, city, updated_at, onboarded")
          .eq("onboarded", true)
          .gte("updated_at", windowStart)
          .order("updated_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("session_participants")
          .select("user_id, session_id, joined_at, status")
          .gte("joined_at", windowStart)
          .order("joined_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("session_participants")
          .select("user_id, session_id, attended_at")
          .not("attended_at", "is", null)
          .gte("attended_at", windowStart)
          .order("attended_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("support_threads")
          .select("id, user_id, status, created_at, last_message_at, admin_unread_count")
          .gte("created_at", windowStart)
          .order("created_at", { ascending: false })
          .limit(limit),
        supabaseAdmin
          .from("user_suspensions")
          .select("id, user_id, reason, created_at, lifted_at")
          .gte("created_at", windowStart)
          .order("created_at", { ascending: false })
          .limit(limit),
      ]);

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

    // Enrich profile-less rows with lightweight identity lookup.
    const idsNeedingProfile = new Set<string>();
    for (const r of (joinsRes.data ?? []) as any[]) if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);
    for (const r of (attRes.data ?? []) as any[]) if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);
    for (const r of (threadsRes.data ?? []) as any[]) if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);
    for (const r of (susRes.data ?? []) as any[]) if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);
    const idsArr = Array.from(idsNeedingProfile);
    const profileMap = new Map<string, { display_name: string | null; username: string | null; city: string | null }>();
    if (idsArr.length > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, username, city")
        .in("id", idsArr);
      for (const p of (profs ?? []) as any[]) {
        profileMap.set(p.id, { display_name: p.display_name, username: p.username, city: p.city });
      }
    }

    // Reports (admin/mod only).
    let reportsRes: any = { data: [] };
    if (canSeeReports) {
      reportsRes = await supabaseAdmin
        .from("reports")
        .select("id, reported_user_id, reporter_id, reason, created_at, status, target_type")
        .gte("created_at", windowStart)
        .order("created_at", { ascending: false })
        .limit(limit);
      for (const r of (reportsRes.data ?? []) as any[]) {
        if (r.reported_user_id && eligible(r.reported_user_id))
          idsNeedingProfile.add(r.reported_user_id);
      }
      if (idsNeedingProfile.size > idsArr.length) {
        const missing = Array.from(idsNeedingProfile).filter((x) => !profileMap.has(x));
        if (missing.length > 0) {
          const { data: extra } = await supabaseAdmin
            .from("profiles")
            .select("id, display_name, username, city")
            .in("id", missing);
          for (const p of (extra ?? []) as any[])
            profileMap.set(p.id, { display_name: p.display_name, username: p.username, city: p.city });
        }
      }
    }

    // Payment attention (mod/admin only, aggregate not row detail).
    let openPayments = 0;
    if (canSeePayments) {
      const { count } = await supabaseAdmin
        .from("participant_payments")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending_review");
      openPayments = count ?? 0;
    }

    const events: PulseEvent[] = [];
    const push = (ev: PulseEvent) => {
      if (!eligible(ev.user_id)) return;
      events.push(ev);
    };

    // Account created + onboarding completed + closure requests.
    let newToday = 0;
    let onboardingCompletedToday = 0;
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
      if (p.deletion_requested_at) {
        push({
          id: `del:${p.id}`,
          ts: p.deletion_requested_at,
          source: "profiles.deletion_requested_at",
          action: "Account closure requested",
          user_id: p.id,
          display_name: profile.display_name,
          username: profile.username,
          city: profile.city,
          severity: "warn",
        });
      }
    }
    for (const p of (ondoneRes.data ?? []) as any[]) {
      if (eligible(p.id) && p.updated_at >= dayStart) onboardingCompletedToday++;
      push({
        id: `onb:${p.id}:${p.updated_at}`,
        ts: p.updated_at,
        source: "profiles.onboarded",
        action: "Onboarding completed",
        user_id: p.id,
        display_name: p.display_name,
        username: p.username,
        city: p.city,
        severity: "info",
      });
    }

    for (const r of (joinsRes.data ?? []) as any[]) {
      const profile = profileMap.get(r.user_id) ?? { display_name: null, username: null, city: null };
      push({
        id: `join:${r.user_id}:${r.session_id}:${r.joined_at}`,
        ts: r.joined_at,
        source: "session_participants.joined_at",
        action: r.status === "waitlisted" ? "Waitlisted for session" : "Joined session",
        user_id: r.user_id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        entity_href: `/sessions/${r.session_id}`,
        entity_label: "session",
        severity: "info",
      });
    }
    let firstAttendanceToday = 0;
    for (const r of (attRes.data ?? []) as any[]) {
      if (!r.attended_at) continue;
      if (eligible(r.user_id) && r.attended_at >= dayStart) firstAttendanceToday++;
      const profile = profileMap.get(r.user_id) ?? { display_name: null, username: null, city: null };
      push({
        id: `att:${r.user_id}:${r.session_id}:${r.attended_at}`,
        ts: r.attended_at,
        source: "session_participants.attended_at",
        action: "Attended session (confirmed)",
        user_id: r.user_id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        entity_href: `/sessions/${r.session_id}`,
        entity_label: "session",
        severity: "info",
      });
    }

    let openSupport = 0;
    for (const t of (threadsRes.data ?? []) as any[]) {
      if (t.status === "open" && eligible(t.user_id)) openSupport++;
      const profile = profileMap.get(t.user_id) ?? { display_name: null, username: null, city: null };
      push({
        id: `sup:${t.id}`,
        ts: t.created_at,
        source: "support_threads",
        action: "Support conversation opened",
        user_id: t.user_id,
        display_name: profile.display_name,
        username: profile.username,
        city: profile.city,
        severity: t.admin_unread_count > 0 ? "warn" : "info",
      });
    }

    let urgentSafety = 0;
    for (const s of (susRes.data ?? []) as any[]) {
      const profile = profileMap.get(s.user_id) ?? { display_name: null, username: null, city: null };
      push({
        id: `sus:${s.id}`,
        ts: s.created_at,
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
        if (!r.reported_user_id) continue;
        const profile = profileMap.get(r.reported_user_id) ?? { display_name: null, username: null, city: null };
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

    events.sort((a, b) => (a.ts < b.ts ? 1 : -1));
    const trimmed = events.slice(0, limit);

    // Recompute newToday from profile rows in day window (all vs eligible).
    const summary: PulseSummary = {
      onlineNow,
      active7d,
      newToday,
      new7d: (newRes.data ?? []).filter((p: any) => eligible(p.id) && p.created_at >= d7).length,
      onboardingCompletedToday,
      firstAttendanceToday,
      openSupport: canSeePayments ? openSupport + openPayments : openSupport,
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
// Reuses the same eligibility predicate + presence source as getAdminUsersGeo.
// -----------------------------------------------------------------------------

export const PRIVACY_MIN_CITY_COUNT = 3;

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
    const { supabase, userId: actorId } = context as any;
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
      supabaseAdmin
        .from("profiles")
        .select("id, city, created_at, onboarded")
        .ilike("city", data.city)
        .limit(20000),
      supabaseAdmin.from("account_classifications").select("user_id, account_kind"),
      supabaseAdmin
        .from("user_presence")
        .select("user_id, last_seen_at")
        .gte("last_seen_at", d7),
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

    const belowThreshold = cityRows.length < PRIVACY_MIN_CITY_COUNT;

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
      belowThreshold,
      privacyThreshold: PRIVACY_MIN_CITY_COUNT,
      generatedAt: new Date().toISOString(),
      scope: includeInternalTest ? "all_accounts" : "real_only",
    };
  });
