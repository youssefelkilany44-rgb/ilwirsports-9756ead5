/**
 * Pillar badges: evaluate at read time from validated sessions + FIFA stat +
 * weekly streak, STORE on earn (never revoked on decay), return state + progress.
 * Rules live in src/lib/pillar-rules.ts. Badges are never awarded by voting.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PillarId, PillarTier } from "@/lib/pillars";

export type PillarBadgeState = {
  earned: { pillar: PillarId; tier: PillarTier; earned_at: string }[];
  progress: import("@/lib/pillar-rules").PillarProgress[];
  /** Tiers earned during this call (play the unlock animation once). */
  newlyEarned: { pillar: PillarId; tier: PillarTier }[];
};

export const getMyPillarBadges = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PillarBadgeState> => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { computeCanonicalReputation } = await import("@/lib/reputation-compute.server");
    const { evaluatePillars } = await import("@/lib/pillar-rules");
    const { PILLARS_ENABLED } = await import("@/lib/pillars");
    const enabled = new Set<string>(PILLARS_ENABLED.map((p) => p.id));

    const since30 = new Date(Date.now() - 30 * 86400_000).toISOString();
    const [repRes, daysRes, earnedRes, kickedRes] = await Promise.all([
      computeCanonicalReputation(supabaseAdmin, userId),
      supabaseAdmin.rpc("user_validated_session_days" as any, { _user: userId } as any),
      supabaseAdmin
        .from("user_pillar_badges" as any)
        .select("pillar,tier,earned_at")
        .eq("user_id", userId)
        .is("revoked_at", null),
      // Conduct proxy for Respect: removed from a session in the last 30 days.
      supabaseAdmin
        .from("session_participants")
        .select("session_id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "kicked" as any)
        .gte("joined_at", since30),
    ]);

    const stats: Record<string, number> = {};
    for (const s of repRes.stats) stats[s.key] = s.value;
    const validatedDays = ((daysRes.data as any[]) ?? []).map((r) => String(r.day).slice(0, 10));
    const earned = ((earnedRes.data as any[]) ?? []).filter((e) => enabled.has(e.pillar));

    const { award, progress } = evaluatePillars({
      stats,
      validatedDays,
      now: Date.now(),
      conductBlocked: Number(kickedRes.count ?? 0) > 0,
      earned,
    });

    const newlyEarned: { pillar: PillarId; tier: PillarTier }[] = [];
    if (award.length > 0) {
      const snapshot = { stats, validatedSessions: new Set(validatedDays).size, at: new Date().toISOString() };
      const { data: inserted } = await supabaseAdmin
        .from("user_pillar_badges" as any)
        .upsert(
          award.map((a) => ({ user_id: userId, pillar: a.pillar, tier: a.tier, snapshot })) as any,
          { onConflict: "user_id,pillar,tier", ignoreDuplicates: true },
        )
        .select("pillar,tier,earned_at");
      for (const row of (inserted as any[]) ?? []) {
        newlyEarned.push({ pillar: row.pillar, tier: row.tier });
        earned.push(row);
      }
      // Re-run so progress reflects the new tier.
      if (newlyEarned.length > 0) {
        const again = evaluatePillars({
          stats,
          validatedDays,
          now: Date.now(),
          conductBlocked: Number(kickedRes.count ?? 0) > 0,
          earned,
        });
        return { earned, progress: again.progress, newlyEarned };
      }
    }
    return { earned, progress, newlyEarned };
  });
