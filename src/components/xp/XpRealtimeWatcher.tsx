/**
 * Global, mount-once watcher for live XP + achievement events.
 *
 * Responsibilities:
 *  - Subscribe to `xp_events` INSERT for the signed-in user (per-event +XP toast).
 *  - Subscribe to `user_achievements` INSERT for the signed-in user
 *    (badge-unlock reveal via shared CompletionScene).
 *  - Track cumulative XP and reveal a one-shot level-up celebration via
 *    the shared CompletionScene primitive when the user crosses a new
 *    level (persisted in localStorage so it never replays; gated by
 *    reduced-motion inside CompletionScene itself for chime/haptics).
 *
 * All reveals share ONE visual language (CompletionScene, same tones,
 * ~4800ms autoCloseMs) with the league / tournament CelebrationsHost.
 * READ-ONLY against XP + achievement logic — purely a presentation layer.
 *
 * Mounted exactly once from `src/routes/__root.tsx`. Do NOT mount elsewhere.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Trophy, Award } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useMyTotalXp } from "@/hooks/use-my-total-xp";
import { levelFromXp } from "@/lib/xp-utils";
import { nextRewardAfter, REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { milestoneHaptic } from "@/lib/haptics";
import { CompletionScene, type CompletionTone } from "@/components/ui/ilwir/CompletionScene";
import { publishRevealState } from "./reveal-diagnostics";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export function reasonLabel(
  reason: string | null | undefined,
  reviewAttendanceLabel = "Attendance from review",
): string {
  if (!reason) return "XP earned";
  switch (reason) {
    case "session_joined":
      return "Joined session";
    case "session_attended":
      return "Attended session";
    case "session_hosted":
      return "Hosted session";
    case "review_attendance":
      return reviewAttendanceLabel;
    case "mvp":
      return "MVP earned";
    case "weekly_plan":
      return "Weekly plan complete";
    case "prayer_logged":
      return "Prayer logged";
    case "streak_bonus":
      return "Streak bonus";
    case "golden_session":
      return "Golden Session ✨";
    default:
      return reason.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function lastLevelKey(userId: string) {
  return `ilwir.xp.last-level-seen.${userId}`;
}
function seenAchievementsKey(userId: string) {
  return `ilwir.badge.revealed.${userId}`;
}

/**
 * The XP/badge reveal is a mini-celebration that should NEVER overlay a
 * critical flow (QR check-in, payment sheet, on-court scoring surface).
 * Toasts still fire on those routes; only the full-scene reveal is
 * suppressed and re-queued for the next safe route.
 */
// NOTE: TanStack file names like `sessions_.$sessionId.arena.tsx` produce
// the URL `/sessions/:sessionId/arena` (the underscore is a route-grouping
// marker and does NOT appear in the pathname). Patterns must match the
// real URL, not the filename.
const BLOCKED_PATTERNS: RegExp[] = [
  /\/sessions\/[^/]+\/checkin/i,
  /\/sessions\/[^/]+\/scan/i,
  /\/sessions\/[^/]+\/payments/i,
  /\/sessions\/[^/]+\/arena/i,
  /\/match\/[^/]+\/scan/i,
  /\/checkout/i,
  /\/membership\/billing/i,
  /\/membership\/checkout/i,
  /\/auth(\/|$)/i,
];
function isBlockedRoute(): boolean {
  if (typeof window === "undefined") return true;
  const p = window.location.pathname;
  return BLOCKED_PATTERNS.some((r) => r.test(p));
}

type RevealItem =
  | {
      kind: "level";
      tone: CompletionTone;
      level: number;
      xpIntoLevel: number;
      xpForNext: number;
      unlockedCode: string | null;
      nextLevel: number | null;
      nextPercent: number | null;
    }
  | {
      kind: "badge";
      tone: CompletionTone;
      code: string;
      title: string;
      description: string | null;
      artUrl: string | null;
    };

export function XpRealtimeWatcher() {
  const { user, session } = useAuth();
  const { t } = useI18n();
  // Read the label via a ref so a locale change never re-creates the realtime channel.
  const tRef = useRef(t);
  tRef.current = t;
  const userId = user?.id ?? null;
  const { totalXp } = useMyTotalXp();
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seenBadgesRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<RevealItem[]>([]);
  const [current, setCurrent] = useState<RevealItem | null>(null);

  const notifyState = useCallback(() => {
    publishRevealState(queueRef.current.length, isBlockedRoute());
  }, []);

  const showNext = useCallback(() => {
    if (current) {
      notifyState();
      return;
    }
    if (isBlockedRoute()) {
      notifyState();
      return;
    }
    const next = queueRef.current.shift();
    if (next) setCurrent(next);
    notifyState();
  }, [current, notifyState]);

  const enqueue = useCallback(
    (item: RevealItem) => {
      queueRef.current.push(item);
      notifyState();
      // Try to open immediately; if blocked, retry on route change / next tick.
      setTimeout(showNext, 60);
    },
    [showNext, notifyState],
  );

  // Retry queue drain on route change (SPA pushState + popstate), tab
  // refocus, and a low-frequency safety poll for reconnect scenarios.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const t = window.setInterval(() => {
      if (!current) showNext();
    }, 2500);
    const onNav = () => {
      if (!current) showNext();
    };
    window.addEventListener("popstate", onNav);
    window.addEventListener("focus", onNav);
    document.addEventListener("visibilitychange", onNav);
    // Patch history.pushState/replaceState once so SPA nav triggers drain.
    const w = window as unknown as { __ilwirNavPatched?: boolean };
    if (!w.__ilwirNavPatched) {
      w.__ilwirNavPatched = true;
      const _push = history.pushState;
      const _replace = history.replaceState;
      history.pushState = function (...args: Parameters<typeof _push>) {
        const r = _push.apply(this, args);
        window.dispatchEvent(new Event("popstate"));
        return r;
      };
      history.replaceState = function (...args: Parameters<typeof _replace>) {
        const r = _replace.apply(this, args);
        window.dispatchEvent(new Event("popstate"));
        return r;
      };
    }
    return () => {
      window.clearInterval(t);
      window.removeEventListener("popstate", onNav);
      window.removeEventListener("focus", onNav);
      document.removeEventListener("visibilitychange", onNav);
    };
  }, [current, showNext]);

  const watcherIdRef = useRef<string>(Math.random().toString(36).slice(2));
  // ---- Realtime "+XP" micro-toasts ----
  useEffect(() => {
    if (!userId || !session?.access_token) return;
    return createSafeChannel(`xp-watcher:${userId}:${watcherIdRef.current}`, (ch) =>
      ch.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "xp_events", filter: `user_id=eq.${userId}` },
        (payload: { new: { id?: string; amount?: number; reason?: string } | null }) => {
          const row = payload.new;
          if (!row?.id || seenIdsRef.current.has(row.id)) return;
          seenIdsRef.current.add(row.id);
          const amount = row.amount ?? 0;
          if (amount <= 0) return;
          toast.success(`+${amount} XP`, {
            description: reasonLabel(row.reason, tRef.current("xp.reason.reviewAttendance")),
            icon: <DiamondIcon className="h-4 w-4 text-gold" />,
            duration: 2600,
          });
        },
      ),
    );
  }, [userId, session?.access_token]);

  // ---- Realtime badge-unlock reveal (shared CompletionScene) ----
  useEffect(() => {
    if (!userId || !session?.access_token) return;
    return createSafeChannel(`badge-watcher:${userId}:${watcherIdRef.current}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "user_achievements",
          filter: `user_id=eq.${userId}`,
        },
        async (payload: { new: { code?: string } | null }) => {
          const code = payload.new?.code;
          if (!code) return;
          // Persist seen-badges so a router remount can't double-reveal.
          let seen: Set<string> = seenBadgesRef.current;
          try {
            const raw = window.localStorage.getItem(seenAchievementsKey(userId));
            if (raw) seen = new Set(JSON.parse(raw));
            seenBadgesRef.current = seen;
          } catch {
            /* ignore */
          }
          if (seen.has(code)) return;
          seen.add(code);
          try {
            window.localStorage.setItem(
              seenAchievementsKey(userId),
              JSON.stringify([...seen].slice(-200)),
            );
          } catch {
            /* ignore */
          }

          // Look up the catalog title/description for the code.
          let title = code,
            description: string | null = null;
          try {
            const { data } = await supabase
              .from("achievements")
              .select("title,description")
              .eq("code", code)
              .maybeSingle();
            if (data) {
              title = (data as any).title ?? code;
              description = (data as any).description ?? null;
            }
          } catch {
            /* ignore */
          }

          const origin = typeof window !== "undefined" ? window.location.origin : "";
          const artUrl = origin
            ? `${origin}/api/public/og/badge/${encodeURIComponent(code)}`
            : null;
          enqueue({ kind: "badge", tone: "emerald", code, title, description, artUrl });
        },
      ),
    );
  }, [userId, session?.access_token, enqueue]);

  // ---- One-shot level-up celebration ----
  useEffect(() => {
    if (!userId || totalXp == null || typeof window === "undefined") return;
    const lvl = levelFromXp(totalXp);
    const currentLevel = lvl.level;
    let lastSeen = 0;
    try {
      lastSeen = Number(window.localStorage.getItem(lastLevelKey(userId)) ?? "0") || 0;
    } catch {}

    // First time we observe this user — record without celebrating
    // (avoid replaying past levels on a fresh device).
    if (lastSeen === 0) {
      try {
        window.localStorage.setItem(lastLevelKey(userId), String(currentLevel));
      } catch {}
      return;
    }

    if (currentLevel > lastSeen) {
      // Persist FIRST so a quick remount can't double-fire.
      try {
        window.localStorage.setItem(lastLevelKey(userId), String(currentLevel));
      } catch {}

      const unlocked = REWARDS_CATALOG.find((r) => r.level > lastSeen && r.level <= currentLevel);
      const next = nextRewardAfter(currentLevel);

      if (unlocked) {
        toast.success(`Level ${currentLevel} · ${unlocked.percent}% reward unlocked!`, {
          description: `Code ${unlocked.code} is live in your Rewards.`,
          icon: <Trophy className="h-4 w-4 text-gold" />,
          duration: 6000,
          action: {
            label: "View",
            onClick: () => {
              try {
                window.location.assign("/rewards");
              } catch {}
            },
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
      try {
        milestoneHaptic([10, 30, 14, 30, 18]);
      } catch {}

      // Premium reveal — shared CompletionScene (same as tournaments/leagues).
      enqueue({
        kind: "level",
        tone: unlocked ? "gold" : "mixed",
        level: currentLevel,
        xpIntoLevel: lvl.xpIntoLevel,
        xpForNext: lvl.xpForNext,
        unlockedCode: unlocked?.code ?? null,
        nextLevel: next?.level ?? null,
        nextPercent: next?.percent ?? null,
      });
    }
  }, [totalXp, userId, enqueue]);

  const handleDone = useCallback(() => {
    setCurrent(null);
    // Drain queue after close.
    setTimeout(showNext, 120);
  }, [showNext]);

  if (!current) return null;

  if (current.kind === "level") {
    const pct = Math.min(
      100,
      Math.round((current.xpIntoLevel / Math.max(1, current.xpForNext)) * 100),
    );
    return (
      <CompletionScene
        open
        tone={current.tone}
        eyebrow={current.unlockedCode ? "Reward Unlocked" : "Level Up"}
        title={`Level ${current.level}`}
        subtitle={
          current.unlockedCode
            ? `Reward code ${current.unlockedCode} is live in your Rewards.`
            : current.nextLevel && current.nextPercent
              ? `Next reward: ${current.nextPercent}% off at Lv ${current.nextLevel}.`
              : "Legend status confirmed."
        }
        icon={Trophy}
        autoCloseMs={4800}
        onDone={handleDone}
      >
        <div
          className="w-full rounded-full border border-emerald-400/25 bg-black/40 p-1"
          role="progressbar"
          aria-label={`Level ${current.level} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div
            className="h-2 rounded-full transition-[width] duration-700 ease-out"
            style={{
              width: `${pct}%`,
              background: "linear-gradient(90deg, oklch(0.78 0.13 80), oklch(0.62 0.16 160))",
              boxShadow: "0 0 20px oklch(0.78 0.13 80 / 0.55)",
            }}
          />
        </div>
        <p className="mt-2 text-center text-[11px] font-semibold uppercase tracking-[0.24em] text-mist tabular-nums">
          {current.xpIntoLevel.toLocaleString()} / {current.xpForNext.toLocaleString()} XP
        </p>
      </CompletionScene>
    );
  }

  // Badge reveal
  return (
    <CompletionScene
      open
      tone="emerald"
      eyebrow="Badge Unlocked"
      title={current.title}
      subtitle={current.description ?? "New achievement added to your locker."}
      icon={Award}
      autoCloseMs={4800}
      onDone={handleDone}
    >
      <div className="flex flex-col items-center gap-4">
        {current.artUrl && (
          <img
            src={current.artUrl}
            alt={`${current.title} badge`}
            width={128}
            height={128}
            loading="eager"
            decoding="async"
            className="h-32 w-32 rounded-2xl border border-emerald-400/25 bg-black/40 object-contain p-2 shadow-[0_0_40px_oklch(0.62_0.16_160/0.35)]"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
        )}
        <button
          type="button"
          onClick={() => {
            try {
              window.location.assign(`/rewards/achievements#${current.code}`);
            } catch {}
          }}
          className="w-full rounded-full border border-emerald-400/40 bg-emerald-500/10 px-5 py-2.5 font-display text-xs font-bold uppercase tracking-[0.24em] text-emerald-100 transition hover:bg-emerald-500/20"
        >
          View badge
        </button>
      </div>
    </CompletionScene>
  );
}
