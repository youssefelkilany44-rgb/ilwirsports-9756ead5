import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Gift, Trophy, Zap } from "lucide-react";
import { usePersonalMotivation } from "@/hooks/use-personal-motivation";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * Watches the user's personal motivation snapshot (tier / Lv / next unlock)
 * and fires a single premium celebration toast when a meaningful milestone
 * is crossed — level-up, tier promotion, or the moment a new reward unlocks.
 *
 * Per-user localStorage dedupe ensures every milestone fires once. When the
 * user has reduced motion enabled (OS or manual override), celebrations are
 * silenced — the milestone is still recorded so it doesn't refire later.
 */
export function MilestoneCelebrations() {
  const { user } = useAuth();
  const { data } = usePersonalMotivation("home");
  const { reduced } = useMotionPreference();
  const fired = useRef(false);

  useEffect(() => {
    if (!user || !data || fired.current) return;
    const key = `ilwir:milestones:${user.id}`;
    let seen: { level?: number; tier?: string; nextLevel?: number | null } = {};
    try {
      seen = JSON.parse(localStorage.getItem(key) ?? "{}");
    } catch {
      seen = {};
    }

    const level = data.level ?? 1;
    const tier = data.tier ?? "Rookie";
    const nextLevel = data.next?.level ?? null;

    const events: Array<{ icon: any; title: string; body: string }> = [];

    if (typeof seen.level === "number" && level > seen.level) {
      events.push({
        icon: Zap,
        title: `Level Up · Lv ${level}`,
        body: data.message ?? "Your ILWIR XP is rising fast.",
      });
    }
    if (seen.tier && tier !== seen.tier && tier !== "Rookie") {
      events.push({
        icon: Trophy,
        title: `${tier} Tier Unlocked`,
        body: `Promotion confirmed. You're now ${tier} tier.`,
      });
    }
    if (
      typeof seen.nextLevel === "number" &&
      nextLevel !== null &&
      seen.nextLevel !== nextLevel &&
      level >= seen.nextLevel
    ) {
      events.push({
        icon: DiamondIcon,
        title: "New Reward Unlocked",
        body: "Open Rewards to claim your latest discount drop.",
      });
    }

    if (!reduced) {
      for (const e of events) {
        const Icon = e.icon;
        toast(e.title, {
          description: e.body,
          icon: <Icon className="h-4 w-4 text-emerald-glow" />,
          duration: 6000,
        });
      }
    }

    // One-time Season Recalibration celebration after the L10+ curve update.
    // Stored XP is unchanged; only the displayed level may rise. Fire once
    // per user, then persist `recalibration_seen = true` so it never refires.
    (async () => {
      try {
        const { data: row } = await supabase
          .from("profiles_private")
          .select("recalibration_seen")
          .eq("id", user.id)
          .maybeSingle();
        if (row && row.recalibration_seen === false) {
          if (!reduced) {
            toast("Season Recalibration 🎁", {
              description: `You're now Level ${level}.`,
              icon: <Gift className="h-4 w-4 text-gold" />,
              duration: 7000,
            });
          }
          await supabase
            .from("profiles_private")
            .update({ recalibration_seen: true })
            .eq("id", user.id);
        }
      } catch {
        /* non-fatal */
      }
    })();

    fired.current = true;
    try {
      localStorage.setItem(key, JSON.stringify({ level, tier, nextLevel }));
    } catch {
      /* ignore */
    }
  }, [user, data, reduced]);

  return null;
}
