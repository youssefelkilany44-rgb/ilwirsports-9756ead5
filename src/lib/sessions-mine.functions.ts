import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { SESSION_LIST_WITH_SPORT, RELATED_SESSION_LIST_SELECT } from "@/lib/sessions-list-projection";

/**
 * Returns the current user's sessions grouped into Active / Upcoming /
 * Hosting / Invited / Pending / Completed / Archived buckets.
 */
export const listMySessionsGrouped = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({})
      .optional()
      .parse(d ?? {}),
  )
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;

    const [
      { data: hostingRows, error: hostingError },
      { data: partRows },
      { data: invitedRows },
      { data: pendingRows },
    ] = await Promise.all([
      supabase
        .from("sessions")
        .select(SESSION_LIST_WITH_SPORT)
        .eq("host_id", userId)
        .order("start_at", { ascending: true }),
      supabase
        .from("session_participants")
        .select(`status, ${RELATED_SESSION_LIST_SELECT}`)
        .eq("user_id", userId),
      supabase
        .from("session_invites")
        .select(`${RELATED_SESSION_LIST_SELECT}, expires_at, revoked_at`)
        .eq("invited_user_id", userId)
        .is("revoked_at", null),
      supabase
        .from("session_access_requests")
        .select(`status, ${RELATED_SESSION_LIST_SELECT}`)
        .eq("user_id", userId)
        .eq("status", "pending"),
    ]);

    // Do not convert a failed owner-scoped host query into a false empty-state.
    if (hostingError) throw new Error("Could not load hosted sessions. Please retry.");
    const now = Date.now();
    const FOUR_H = 4 * 60 * 60 * 1000;

    const hostingAll = (hostingRows ?? []) as any[];
    // Hosting bucket only shows live + upcoming hosted sessions. Past or
    // cancelled hosted sessions fall into history via the merged `all` map
    // below (so they appear under History for both hosts and players).
    const hosting = hostingAll.filter((s: any) => {
      const start = new Date(s.start_at).getTime();
      const end = s.end_at ? new Date(s.end_at).getTime() : start + 3 * 60 * 60 * 1000;
      if (s.status === "cancelled" || s.status === "completed") return false;
      return now <= end;
    });
    // Participant "dropout" set — a viewer whose row is in any of these
    // statuses is no longer active in that session. We used to check
    // "cancelled" only, which meant a "left" or "kicked" row kept the session
    // stuck in My Sessions forever.
    const DROPOUT_STATUSES = new Set(["cancelled", "left", "kicked"]);
    const joinedSessions = ((partRows ?? []) as any[])
      .map((r) => ({ ...(r.session ?? {}), _my_part_status: r.status }))
      .filter((s) => s && s.id)
      .filter((s) => {
        // Keep user-dropout sessions only while they're still rejoinable
        // (session itself isn't cancelled and end time hasn't passed).
        // Past user-left / user-kicked sessions stay hidden so My Sessions
        // doesn't cling to them forever.
        if (!DROPOUT_STATUSES.has(s._my_part_status)) return true;
        if (s.status === "cancelled") return true; // host cancelled — show in archived
        const start = new Date(s.start_at).getTime();
        const end = s.end_at ? new Date(s.end_at).getTime() : start + 3 * 60 * 60 * 1000;
        return Date.now() <= end;
      });

    const all = new Map<string, any>();
    for (const s of [
      ...hostingAll.map((h) => ({ ...h, _hosting: true, is_host: true })),
      ...joinedSessions,
    ]) {
      if (!all.has(s.id)) all.set(s.id, s);
      else all.set(s.id, { ...all.get(s.id), ...s });
    }

    const active: any[] = [];
    const upcoming: any[] = [];
    const completed: any[] = [];
    const archived: any[] = [];
    for (const s of all.values()) {
      const start = new Date(s.start_at).getTime();
      const end = s.end_at ? new Date(s.end_at).getTime() : start + 3 * 60 * 60 * 1000;
      if (s.status === "cancelled") {
        archived.push(s);
      } else if (now > end || s.status === "completed") {
        completed.push(s);
      } else if (now >= start - FOUR_H && now <= end) {
        active.push(s);
      } else {
        upcoming.push(s);
      }
    }

    const invited = ((invitedRows ?? []) as any[])
      .map((r: any) => r.session)
      .filter((s) => s && s.id && !all.has(s.id));

    const pending = ((pendingRows ?? []) as any[])
      .map((r: any) => r.session)
      .filter((s) => s && s.id);

    const sortAsc = (a: any, b: any) =>
      new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    const sortDesc = (a: any, b: any) =>
      new Date(b.start_at).getTime() - new Date(a.start_at).getTime();

    // Attach venue_badge to every bucket so PremiumSessionCard renders the
    // reputation chip on My Sessions too.
    const { attachVenueBadges } = await import("@/lib/venue-badge.server");
    const allBuckets = [active, upcoming, hosting, invited, pending, completed, archived];
    const flat = allBuckets.flat();
    const enriched = await attachVenueBadges(supabase, flat);
    const badgeById = new Map(enriched.map((r) => [r.id, r.venue_badge]));
    const socialById = new Map(enriched.map((r) => [r.id, (r as any).venue_social ?? null]));
    const withBadge = (arr: any[]) =>
      arr.map((s) => ({
        ...s,
        venue_badge: badgeById.get(s.id) ?? null,
        venue_social: socialById.get(s.id) ?? null,
      }));

    // ── M1: 30-day history cutoff for non-(history.full) tiers. ─────────
    // Pro/Elite see unlimited joined history; free/plus get 30 days.
    // Host-owned session history is always included for safe reuse.
    // We surface `historyTruncated` when older joined history is hidden.
    const { hasPerk, FREE_LIMITS } = await import("@/lib/membership-perks");
    // History is tier-gated; ongoing/hosted sessions are NOT. A transient
    // entitlement lookup failure must never hide a game the host is running.
    // Fail closed for historical rows only, not for the user's live roster.
    let historyAvailable = false;
    let hasFullHistory = false;
    try {
      const tierResult = await resolveActiveMembershipTier(supabase, userId);
      if (tierResult.ok) {
        historyAvailable = true;
        hasFullHistory = hasPerk(tierResult.tier, "history.full");
      }
    } catch {
      // Deliberately no history fallback: cannot authorize extra old records.
    }
    const { scopeMySessionHistory, includeOwnedSessionHistory } = await import("@/lib/sessions-mine-history");
    const history = scopeMySessionHistory({
      completed, archived, historyAvailable, hasFullHistory,
      now, historyDays: FREE_LIMITS.historyDays,
    });
    const { completedScoped, archivedScoped } = history;
    // A host always has access to the history of games they organised.
    // Membership limits apply only to sessions the user joined as a player:
    // retaining the host's own records is necessary to safely reuse a game.
    const hostedCompletedHistory = includeOwnedSessionHistory(completedScoped, completed);
    const hostedArchivedHistory = includeOwnedSessionHistory(archivedScoped, archived);
    const historyTruncated =
      hostedCompletedHistory.length < completed.length ||
      hostedArchivedHistory.length < archived.length;

    return {
      active: withBadge(active).sort(sortAsc),
      upcoming: withBadge(upcoming).sort(sortAsc),
      hosting: withBadge(hosting).sort(sortAsc),
      invited: withBadge(invited).sort(sortAsc),
      pending: withBadge(pending).sort(sortAsc),
      completed: withBadge(hostedCompletedHistory).sort(sortDesc),
      archived: withBadge(hostedArchivedHistory).sort(sortDesc),
      historyTruncated,
      historyUnavailable: !historyAvailable,
      historyDays: historyAvailable && !hasFullHistory ? FREE_LIMITS.historyDays : null,
    };
  });
