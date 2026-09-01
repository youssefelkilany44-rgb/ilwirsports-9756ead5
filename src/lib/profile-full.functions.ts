/**
 * Full per-user profile data for the public profile page (/u/$handle).
 * Returns deeper data than the QuickSheet (attendance, achievements,
 * recent sessions, weekly XP) without re-fetching identity basics.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({ userId: z.string().uuid() });

export type FullProfileExtras = {
  attendance: {
    attended: number;
    no_show: number;
    joined: number;
    rate: number; // 0..100
    hours: number; // estimated
  };
  achievements: Array<{
    code: string;
    title: string;
    description: string | null;
    icon: string | null;
    unlocked_at: string;
  }>;
  recent_sessions: Array<{
    id: string;
    title: string | null;
    sport_name: string | null;
    venue_name: string | null;
    start_at: string;
    status: "attended" | "joined" | "no_show" | "hosted";
  }>;
  weekly_xp: Array<{ week: string; xp: number }>; // last 8 weeks, oldest first
};

function weekKey(iso: string): string {
  const d = new Date(iso);
  // Monday-start week key YYYY-Www
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

export const getFullProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Input>) => Input.parse(d))
  .handler(async ({ data, context }): Promise<FullProfileExtras> => {
    const { supabase } = context as any;
    const targetId = data.userId;
    const since60d = new Date(Date.now() - 60 * 86400_000).toISOString();

    const [partsRes, hostedRes, achievementsRes, xpRes] = await Promise.all([
      supabase
        .from("session_participants")
        .select("id, status, session:session_id(id, title, start_at, end_at, venue_name, sports(name))")
        .eq("user_id", targetId)
        .order("joined_at", { ascending: false })
        .limit(200),
      supabase
        .from("sessions")
        .select("id, title, start_at, end_at, venue_name, sports(name)")
        .eq("host_id", targetId)
        .order("start_at", { ascending: false })
        .limit(20),
      supabase
        .from("user_achievements")
        .select(
          "code, unlocked_at, achievement:achievements!user_achievements_code_fkey(title, description, icon)",
        )
        .eq("user_id", targetId)
        .order("unlocked_at", { ascending: false })
        .limit(8),
      supabase
        .from("xp_events")
        .select("amount, created_at")
        .eq("user_id", targetId)
        .gte("created_at", since60d)
        .limit(500),
    ]);

    if (partsRes.error) throw new Error(`Failed to load session participation: ${partsRes.error.message}`);
    if (hostedRes.error) throw new Error(`Failed to load hosted sessions: ${hostedRes.error.message}`);
    if (achievementsRes.error) throw new Error(`Failed to load achievements: ${achievementsRes.error.message}`);
    if (xpRes.error) throw new Error(`Failed to load XP events: ${xpRes.error.message}`);

    // Attendance
    const parts = (partsRes.data ?? []) as any[];
    const partIds = parts.map((p) => p.id).filter(Boolean);
    const noShowPartIds = new Set<string>();
    if (partIds.length > 0) {
      // Use SECURITY DEFINER RPC to aggregate no-shows across all profile viewers (T160 / FR-E73)
      const { data: noShowLogs, error: noShowErr } = await supabase.rpc(
        "get_user_no_show_participant_ids",
        { _participant_ids: partIds },
      );
      if (noShowErr) {
        // Fallback to direct table query if RPC unapplied
        const { data: directLogs, error: dirErr } = await supabase
          .from("attendance_audit_log")
          .select("participant_id")
          .in("participant_id", partIds)
          .eq("action", "no_show");
        if (dirErr) {
          throw new Error(`Failed to query attendance audit log: ${dirErr.message}`);
        }
        for (const log of (directLogs ?? []) as any[]) {
          if (log.participant_id) noShowPartIds.add(log.participant_id);
        }
      } else if (noShowLogs) {
        for (const log of noShowLogs as any[]) {
          const pid = typeof log === "string" ? log : log?.participant_id;
          if (pid) noShowPartIds.add(pid);
        }
      }
    }


    let attended = 0,
      joined = 0,
      hoursMinutes = 0;
    for (const p of parts) {
      if (p.status === "attended") attended++;
      else if (p.status === "joined") joined++;
      const s = p.session;
      if (s?.start_at && s?.end_at && p.status === "attended") {
        const ms = new Date(s.end_at).getTime() - new Date(s.start_at).getTime();
        if (ms > 0 && ms < 8 * 3600_000) hoursMinutes += ms;
      }
    }
    const noShow = noShowPartIds.size;
    const playedTotal = attended + noShow;
    const rate = playedTotal > 0 ? Math.round((attended / playedTotal) * 100) : 0;
    const hours = Math.round((hoursMinutes / 3600_000) * 10) / 10;

    // Recent sessions: merge hosted + participated
    const recent: FullProfileExtras["recent_sessions"] = [];
    for (const h of (hostedRes.data ?? []) as any[]) {
      recent.push({
        id: h.id,
        title: h.title,
        sport_name: h.sports?.name ?? null,
        venue_name: h.venue_name,
        start_at: h.start_at,
        status: "hosted",
      });
    }
    for (const p of parts) {
      const s = p.session;
      if (!s) continue;
      if (recent.some((r) => r.id === s.id)) continue;
      const status = noShowPartIds.has(p.id) ? "no_show" : (p.status as any);
      recent.push({
        id: s.id,
        title: s.title,
        sport_name: s.sports?.name ?? null,
        venue_name: s.venue_name,
        start_at: s.start_at,
        status,
      });
    }
    recent.sort((a, b) => +new Date(b.start_at) - +new Date(a.start_at));
    const recent_sessions = recent.slice(0, 6);

    // Achievements
    const achievements = ((achievementsRes.data ?? []) as any[])
      .map((a) => ({
        code: a.code,
        title: a.achievement?.title ?? a.code,
        description: a.achievement?.description ?? null,
        icon: a.achievement?.icon ?? null,
        unlocked_at: a.unlocked_at,
      }))
      .filter((a) => !!a.title);

    // Weekly XP buckets — last 8 weeks
    const buckets = new Map<string, number>();
    for (const ev of (xpRes.data ?? []) as any[]) {
      const k = weekKey(ev.created_at);
      buckets.set(k, (buckets.get(k) ?? 0) + (ev.amount ?? 0));
    }
    const weeks: Array<{ week: string; xp: number }> = [];
    const now = new Date();
    const monday = new Date(now);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    for (let i = 7; i >= 0; i--) {
      const d = new Date(monday);
      d.setUTCDate(d.getUTCDate() - i * 7);
      const k = d.toISOString().slice(0, 10);
      weeks.push({ week: k, xp: buckets.get(k) ?? 0 });
    }

    return {
      attendance: { attended, no_show: noShow, joined, rate, hours },
      achievements,
      recent_sessions,
      weekly_xp: weeks,
    };
  });
