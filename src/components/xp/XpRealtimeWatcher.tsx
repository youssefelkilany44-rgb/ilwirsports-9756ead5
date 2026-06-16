/**
 * Global, mount-once watcher for live XP events.
 *
 * Responsibilities:
 *  - Subscribe to `xp_events` INSERT for the signed-in user.
 *  - Fire a one-shot "+X XP · {reason}" sonner toast per event (deduped by id).
 *  - Track cumulative XP and trigger a one-shot reward-tier / level-up
 *    celebration when the user crosses a new level (gated by reduced-motion
 *    for haptics + persisted in localStorage so it never replays).
 *
 * READ-ONLY against XP logic — purely a presentation layer over realtime.
 *
 * Mounted exactly once from `src/routes/__root.tsx`. Do NOT mount elsewhere.
 */
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Sparkles, Trophy } from "lucide-react";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useAuth } from "@/lib/auth";
import { useMyTotalXp } from "@/hooks/use-my-total-xp";
import { levelFromXp } from "@/lib/xp-utils";
import { nextRewardAfter, REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { milestoneHaptic } from "@/lib/haptics";

function reasonLabel(reason: string | null | undefined): string {
  if (!reason) return "XP earned";
  switch (reason) {
    case "session_joined":   return "Joined session";
    case "session_attended": return "Attended session";
    case "session_hosted":   return "Hosted session";
    case "mvp":              return "MVP earned";
    case "weekly_plan":      return "Weekly plan complete";
    case "prayer_logged":    return "Prayer logged";
    case "streak_bonus":     return "Streak bonus";
    case "golden_session":   return "Golden Session ✨";
    default:                 return reason.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function lastLevelKey(userId: string) {
  return `ilwir.xp.last-level-seen.${userId}`;
}

export function XpRealtimeWatcher() {
  const { user, session } = useAuth();
  const userId = user?.id ?? null;
  const totalXp = useMyTotalXp();
  const seenIdsRef = useRef<Set<string>>(new Set());

  const watcherIdRef = useRef<string>(Math.random().toString(36).slice(2));
  // ---- Realtime "+XP" micro-toasts ----
  useEffect(() => {
    if (!userId || !session?.access_token) return;
    const ch = supabase
      .channel(`xp-watcher:${userId}:${watcherIdRef.current}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "xp_events", filter: `user_id=eq.${userId}` },
        (payload) => {
          const row = payload.new as { id?: string; amount?: number; reason?: string } | null;
          if (!row?.id || seenIdsRef.current.has(row.id)) return;
          seenIdsRef.current.add(row.id);
          const amount = row.amount ?? 0;
          if (amount <= 0) return;
          toast.success(`+${amount} XP`, {
            description: reasonLabel(row.reason),
            icon: <Sparkles className="h-4 w-4 text-gold" />,
            duration: 2600,
          });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [userId, session?.access_token]);

  // ---- One-shot level-up celebration ----
  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    const currentLevel = levelFromXp(totalXp).level;
    let lastSeen = 0;
    try {
      lastSeen = Number(window.localStorage.getItem(lastLevelKey(userId)) ?? "0") || 0;
    } catch {}

    // First time we observe this user — record without celebrating
    // (avoid replaying past levels on a fresh device).
    if (lastSeen === 0) {
      try { window.localStorage.setItem(lastLevelKey(userId), String(currentLevel)); } catch {}
      return;
    }

    if (currentLevel > lastSeen) {
      // Persist FIRST so a quick remount can't double-fire.
      try { window.localStorage.setItem(lastLevelKey(userId), String(currentLevel)); } catch {}

      // Did we cross a reward tier? Show the reward in the toast.
      const unlocked = REWARDS_CATALOG.find(
        (r) => r.level > lastSeen && r.level <= currentLevel,
      );
      const next = nextRewardAfter(currentLevel);

      if (unlocked) {
        toast.success(`Level ${currentLevel} · ${unlocked.percent}% reward unlocked!`, {
          description: `Code ${unlocked.code} is live in your Rewards.`,
          icon: <Trophy className="h-4 w-4 text-gold" />,
          duration: 6000,
          action: {
            label: "View",
            onClick: () => { try { window.location.assign("/rewards"); } catch {} },
          },
        });
      } else {
        toast.success(`Level up — Lv ${currentLevel}`, {
          description: next
            ? `Next reward: ${next.percent}% off at Lv ${next.level}.`
            : "Legend status confirmed.",
          icon: <Trophy className="h-4 w-4 text-gold" />,
          duration: 5000,
        });
      }
      try { milestoneHaptic([10, 30, 14, 30, 18]); } catch {}
    }
  }, [totalXp, userId]);

  return null;
}
