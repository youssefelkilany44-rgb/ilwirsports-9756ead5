/**
 * Public-safe reputation radar — exposes the 6-stat hexagon
 * (ATT/PAC/STA/ENG/DIS/IMM) for a target user, gated by their
 * `profiles_private.reputation_public` toggle.
 *
 * Cross-user safe: never reads another user's xp_events directly from the
 * client. The server-side compute uses supabaseAdmin (RLS bypassed) only
 * AFTER the toggle check passes. Self always sees own radar.
 *
 * Delegates to the one canonical reputation compute used by getAthleteStats.
 * Returns a compact { public, isSelf, stats?, streak? } shape — no PII.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeCanonicalReputation } from "@/lib/reputation-compute.server";
import type { StatKey } from "@/lib/stat-meta";

export type RadarStat = { key: StatKey; value: number; label?: string; tip?: string; how?: string };
export type PublicReputation =
  | {
      public: true;
      isSelf: boolean;
      stats: RadarStat[];
      streak: number;
      ovr: number;
      tier: { label: string; tone: "gold" | "emerald" | "mist" };
      debug: {
        attended60: number;
        joined60: number;
        attendedRatio: number;
        sessions30: number;
        weakestAxis: { key: StatKey; value: number };
        disBucket: "weak" | "ok" | "strong";
        tierThresholds: number[];
        level: number;
        xpTotalAllTime: number;
      };
    }
  | { public: false; isSelf: boolean };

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

    const reputation = await computeCanonicalReputation(supabaseAdmin, targetId);

    return {
      public: true,
      isSelf,
      stats: reputation.stats,
      streak: reputation.signals.streakCurrent,
      ovr: reputation.ovr,
      tier: reputation.tier,
      debug: reputation.debug,
    };
  });
