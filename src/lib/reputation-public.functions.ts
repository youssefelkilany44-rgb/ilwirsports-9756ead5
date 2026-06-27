/**
 * Public-safe reputation radar — exposes the 6-stat hexagon
 * (ATT/PAC/STA/ENG/DIS/IMM) for a target user, gated by their
 * `profiles_private.reputation_public` toggle.
 *
 * Cross-user safe: never reads another user's xp_events directly from the
 * client. The server-side compute uses supabaseAdmin (RLS bypassed) only
 * AFTER the toggle check passes. Self always sees own radar.
 *
 * Same math as getAthleteStats (kept local to avoid coupling). Returns a
 * compact { public, isSelf, stats?, streak? } shape — no PII.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { levelFromXp } from "@/lib/xp-utils";

export type RadarStat = { key: "ATT" | "PAC" | "STA" | "ENG" | "DIS" | "IMM"; value: number };
export type PublicReputation =
  | { public: true; isSelf: boolean; stats: RadarStat[]; streak: number }
  | { public: false; isSelf: boolean };

const clamp = (n: number, min = 0, max = 99) => Math.max(min, Math.min(max, Math.round(n)));

export const getPublicReputation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data, context }): Promise<PublicReputation> => {
    const { userId: viewerId } = context as any;
    const targetId = data.userId;
    const isSelf = viewerId === targetId;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!isSelf) {
      const { data: priv } = await supabaseAdmin
        .from("profiles_private")
        .select("reputation_public")
        .eq("id", targetId)
        .maybeSingle();
      const isPublic = priv?.reputation_public !== false; // default true if missing
      if (!isPublic) return { public: false, isSelf: false };
    }

    const now = Date.now();
    const since90 = new Date(now - 90 * 86400_000).toISOString();

    const [xpRes, partsRes, xpAllRes] = await Promise.all([
      supabaseAdmin
        .from("xp_events")
        .select("amount,reason,created_at")
        .eq("user_id", targetId)
        .gte("created_at", since90)
        .order("created_at", { ascending: false })
        .limit(800),
      supabaseAdmin
        .from("session_participants")
        .select("status,joined_at")
        .eq("user_id", targetId)
        .gte("joined_at", since90)
        .limit(400),
      supabaseAdmin
        .from("xp_events")
        .select("amount")
        .eq("user_id", targetId),
    ]);

    const xpEvents: any[] = xpRes.data ?? [];
    const parts: any[] = partsRes.data ?? [];
    const r = (k: string) => xpEvents.filter((e) => e.reason === k).length;
    const mvp = r("mvp") + r("mvp_award");
    const hosted = r("session_hosted");
    const prayers = r("prayer") + r("prayer_streak_milestone");
    const referrals = r("share_referral_join") + r("friend_invite");
    const planDone = r("plan_complete") + r("weekly_mission") + r("goal_logged");
    const shares = r("player_shared");
    const punctuality = r("punctuality");
    const noShowAvoided = r("no_show_avoided");
    const ratings = r("positive_rating");

    let joined60 = 0, attended60 = 0, sessions30 = 0;
    const since30Ms = now - 30 * 86400_000;
    const since60Ms = now - 60 * 86400_000;
    for (const p of parts) {
      const t = new Date(p.joined_at).getTime();
      if (t >= since60Ms) {
        joined60++;
        if (p.status === "attended") attended60++;
      }
      if (t >= since30Ms) sessions30++;
    }
    const consistency = joined60 > 0 ? Math.round((attended60 / joined60) * 100) : 0;
    // Unified level: ALL-TIME XP via shared levelFromXp (matches self/athlete-stats).
    const xpTotalAllTime = (xpAllRes.data ?? []).reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
    const { level } = levelFromXp(xpTotalAllTime);

    // Streak: consecutive days with any xp_event
    const dayKeys = new Set<string>();
    for (const e of xpEvents) {
      const d = new Date(e.created_at);
      dayKeys.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    }
    let streakCurrent = 0;
    const cursor = new Date();
    while (dayKeys.has(`${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`)) {
      streakCurrent++;
      cursor.setDate(cursor.getDate() - 1);
    }

    const stats: RadarStat[] = [
      { key: "ATT", value: clamp(40 + mvp * 5 + hosted * 2 + ratings * 1.5) },
      { key: "PAC", value: clamp(35 + sessions30 * 6) },
      { key: "STA", value: clamp(consistency * 0.7 + Math.min(joined60, 20) * 1.5 + 20) },
      { key: "ENG", value: clamp(30 + prayers * 2 + planDone * 3 + shares * 2 + (level - 1) * 2) },
      { key: "DIS", value: clamp(45 + punctuality * 3 + noShowAvoided * 3 + streakCurrent * 2 - (joined60 - attended60) * 4) },
      { key: "IMM", value: clamp(40 + mvp * 4 + hosted * 3 + referrals * 3 + (level - 1) * 1.5) },
    ];

    return { public: true, isSelf, stats, streak: streakCurrent };
  });
