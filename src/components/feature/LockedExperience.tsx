import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShoppingBag, Shield, Trophy, MessageCircle, Home as HomeIcon, Calendar, Lock, ArrowLeft, Zap, Info, TrendingDown, TrendingUp, BellOff, Moon, EyeOff } from "lucide-react";
import type { FeatureFlag, FeatureKey } from "@/lib/feature-flags";
import { generateLockedMotivation } from "@/lib/locked-motivation.functions";
import { useAuth } from "@/lib/auth";
import { useEtaToastPrefs } from "@/lib/eta-toast-prefs";
import { evaluateToast, type ToastSuppressionReason } from "@/lib/eta-math";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

// ─────────────────────────────────────────────────────────────────────────────
// Theme map per feature
// ─────────────────────────────────────────────────────────────────────────────

type Theme = {
  Icon: typeof ShoppingBag;
  eyebrow: string;
  defaultTitle: string;
  defaultMessage: string;
  accent: "emerald" | "gold" | "duo";
  scene: "store" | "clubs" | "tournaments" | "default";
};

const THEMES: Record<FeatureKey, Theme> = {
  store: {
    Icon: ShoppingBag,
    eyebrow: "Store · Premium Drop Loading",
    defaultTitle: "ILWIR Store Is Coming Soon",
    defaultMessage:
      "Keep earning XP through sessions, attendance, Barakah streaks, and community activity to unlock exclusive discounts, premium jerseys, rewards, and limited drops.",
    accent: "duo",
    scene: "store",
  },
  clubs: {
    Icon: Shield,
    eyebrow: "Brotherhood · Forming",
    defaultTitle: "Brotherhood Clubs Are Preparing Something Bigger.",
    defaultMessage: "Squads, loyalty, ranks and rivalries. Your club chapter is being engraved.",
    accent: "emerald",
    scene: "clubs",
  },
  tournaments: {
    Icon: Trophy,
    eyebrow: "Arena · Drawing Brackets",
    defaultTitle: "The Arena Opens Soon. Prepare Your Squad.",
    defaultMessage:
      "Cup nights, knockout rounds, championship glory. Your seed is being earned every session.",
    accent: "gold",
    scene: "tournaments",
  },
  chats: {
    Icon: MessageCircle,
    eyebrow: "Lines · Reopening",
    defaultTitle: "Brotherhood Lines Reopen Soon",
    defaultMessage: "Conversations of legends are being threaded back together.",
    accent: "emerald",
    scene: "default",
  },
  home: {
    Icon: HomeIcon,
    eyebrow: "Home · Polishing The Pitch",
    defaultTitle: "The Home Of Brothers Returns Soon",
    defaultMessage: "We're tuning the home you love. The whistle blows again shortly.",
    accent: "duo",
    scene: "default",
  },
  sessions: {
    Icon: Calendar,
    eyebrow: "Pitch · Warming Up",
    defaultTitle: "Sessions Return Stronger",
    defaultMessage: "Stay warm. Your next match is closer than you think.",
    accent: "emerald",
    scene: "default",
  },
  memberships: {
    Icon: Trophy,
    eyebrow: "Memberships · Coming Soon",
    defaultTitle: "ILWIR Memberships Are Almost Ready",
    defaultMessage: "Premium hosting, featured spotlights, and Barakah perks — launching shortly.",
    accent: "gold",
    scene: "default",
  },
  home_store_drops: {
    Icon: ShoppingBag,
    eyebrow: "Drops · Coming Soon",
    defaultTitle: "Store Drops Coming Soon",
    defaultMessage: "Jersey drops and merchandise will appear here when the store launches.",
    accent: "gold",
    scene: "store",
  },
  ai_calls: {
    Icon: MessageCircle,
    eyebrow: "AI Confirm Calls · Coming Soon",
    defaultTitle: "ILWIR Will Call Players Who Don't Reply",
    defaultMessage:
      "A short warm AI voice call confirms your roster before kickoff. Launching shortly.",
    accent: "gold",
    scene: "default",
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

export function LockedExperience({ flag }: { flag: FeatureFlag }) {
  const theme = THEMES[flag.key];
  const generate = useServerFn(generateLockedMotivation);
  const { isConfirmedAuthenticated } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Single source of truth: server returns AI line + level / xp / next / etaDays
  // so the locked screen always reflects the user's real position in the
  // ecosystem and personalises the teaser content + countdown.
  const { data: ai } = useQuery({
    queryKey: ["locked", "motivation", flag.key],
    queryFn: () => generate({ data: { feature: flag.key } }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    enabled: isConfirmedAuthenticated,
    retry: false,
  });

  const xp = ai?.xp ?? 0;
  const level = ai?.level ?? 1;
  const next = ai?.next ?? null;
  const etaDays = ai?.etaDays ?? null;
  const lowDays = (ai as any)?.lowDays ?? null;
  const highDays = (ai as any)?.highDays ?? null;
  const breakdown = (ai as any)?.breakdown ?? null;

  // ── Significant ETA-shift toast ─────────────────────────────────────────
  // Compare to last seen ETA for this reward tier; fire a premium toast
  // when the prediction moves enough — gated by the user's notification
  // preferences (frequency / quiet hours) and reduced-motion setting.
  const { reduced: reducedMotion } = useMotionPreference();
  const prefs = useEtaToastPrefs();
  const toastedRef = useRef(false);
  const [lastSuppression, setLastSuppression] = useState<{
    reason: ToastSuppressionReason;
    deltaDays: number;
  } | null>(null);
  useEffect(() => {
    if (!next || etaDays == null) return;
    const key = `ilwir.eta.last.${next.level}`;
    try {
      const raw = localStorage.getItem(key);
      const prev = raw ? (JSON.parse(raw) as { eta: number; at: number }) : null;
      const now = Date.now();
      if (prev && !toastedRef.current) {
        const delta = etaDays - prev.eta;
        const decision = evaluateToast({
          deltaDays: delta,
          prefs,
          reducedMotion,
        });
        if (decision.fire) {
          toastedRef.current = true;
          const faster = delta < 0;
          const abs = Math.abs(delta);
          toast(faster ? `ETA accelerated · ${abs}d faster` : `ETA slipped · ${abs}d further`, {
            description: faster
              ? `Lv ${next.level} → ${next.percent}% off now ~${etaDays}d at your pace.`
              : `Stay consistent — Lv ${next.level} now ~${etaDays}d away.`,
            icon: faster ? "⚡" : "⏳",
            className:
              "border border-[var(--gold)]/40 bg-gradient-to-r from-[var(--emerald-deep)]/90 to-[var(--gold)]/15 text-pearl backdrop-blur-xl",
            duration: 5500,
          });
          setLastSuppression(null);
        } else if (decision.reason && decision.reason !== "below-threshold") {
          // Only surface a suppression chip when we *would* have fired but
          // chose not to (quiet hours / off / reduced motion). Sub-threshold
          // shifts are too noisy to flag.
          setLastSuppression({ reason: decision.reason, deltaDays: delta });
        }
      }
      localStorage.setItem(key, JSON.stringify({ eta: etaDays, at: now }));
    } catch {
      // ignore storage errors
    }
  }, [next?.level, etaDays, prefs, reducedMotion]);

  const headline = flag.title?.trim() || theme.defaultTitle;
  const subline = flag.message?.trim() || theme.defaultMessage;

  if (mounted && !isConfirmedAuthenticated) {
    return (
      <div className="relative isolate min-h-[calc(100dvh-var(--bottom-nav-h)-2rem)] overflow-hidden">
        <SceneBackdrop scene={theme.scene} />
        <div className="relative z-10 mx-auto flex max-w-md flex-col items-center px-6 pb-16 pt-16 text-center">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/5">
            <Lock className="h-6 w-6 text-white/80" aria-hidden />
          </div>
          <h1 className="font-display text-[1.9rem] font-black leading-[1.05] tracking-tight">
            <MetallicText accent={theme.accent}>{headline}</MetallicText>
          </h1>
          <p className="mt-4 max-w-sm text-balance text-[15px] leading-relaxed text-white/70">
            Sign in to unlock your personalised journey, level progress, and ETA to the next reward.
          </p>
          <Link
            to="/login"
            search={{ redirect: typeof window !== "undefined" ? window.location.pathname : "/" }}
            className="mt-7 inline-flex items-center justify-center rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition hover:bg-white/90 active:scale-[0.98]"
          >
            Sign in to continue
          </Link>
          <p className="mt-3 text-xs text-white/50">{subline}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative isolate min-h-[calc(100dvh-var(--bottom-nav-h)-2rem)] overflow-hidden">
      {/* Scene-specific cinematic backdrop */}
      <SceneBackdrop scene={theme.scene} />

      <div className="relative z-10 mx-auto flex max-w-md flex-col items-center px-6 pb-16 pt-10 text-center">
        <Eyebrow theme={theme} />

        <motion.h1
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
          className="mt-5 font-display text-[2.1rem] font-black leading-[1.05] tracking-tight"
        >
          <MetallicText accent={theme.accent}>{headline}</MetallicText>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.25 }}
          className="mt-4 max-w-sm text-[13.5px] leading-relaxed text-mist"
        >
          {subline}
        </motion.p>

        {/* AI motivational line — references the user's tier + next unlock */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: ai?.message ? 1 : 0 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="mt-6 flex items-center gap-2 rounded-full border border-border/60 bg-card/50 px-4 py-2 text-[11px] font-medium text-pearl/90 backdrop-blur-xl"
        >
          <DiamondIcon className="h-3 w-3 text-[var(--gold)]" />
          <span className="line-clamp-2 text-left">{ai?.message ?? "…"}</span>
        </motion.div>

        {/* Next-unlock ETA strip — adapts to recent XP velocity */}
        {next && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.5 }}
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-[var(--gold)]/30 bg-gradient-to-r from-[var(--emerald-deep)]/40 to-[var(--gold)]/15 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-pearl"
          >
            <Zap className="h-3 w-3 text-[var(--gold-soft)]" />
            Next unlock · Lv {next.level} · {next.percent}% off
            {etaDays != null && etaDays > 0 && (
              <span className="text-mist/80 normal-case tracking-normal">
                · ~{etaDays}d
                {lowDays != null && highDays != null && highDays > lowDays && (
                  <span className="text-mist/60">
                    {" "}
                    ±{Math.max(1, Math.round((highDays - lowDays) / 2))}d
                  </span>
                )}{" "}
                at your pace
              </span>
            )}
            {etaDays === 0 && (
              <span className="text-emerald-glow normal-case tracking-normal">· ready now</span>
            )}
          </motion.div>
        )}

        {lastSuppression?.reason && (
          <SuppressionChip reason={lastSuppression.reason} deltaDays={lastSuppression.deltaDays} />
        )}

        {next && etaDays != null && etaDays > 0 && breakdown && (
          <EtaBreakdown
            etaDays={etaDays}
            lowDays={lowDays}
            highDays={highDays}
            breakdown={breakdown}
            rewardLevel={next.level}
          />
        )}

        <XpProgress xp={xp} level={level} next={next} etaDays={etaDays} />

        {/* Locked reward / teaser cards — adapt to the user's level */}
        {theme.scene === "store" && <StoreTeaserCards level={level} />}
        {theme.scene === "clubs" && <ClubsTeaserCards level={level} />}
        {theme.scene === "tournaments" && <TournamentsTeaserCards level={level} />}

        <BackToTabButton featureKey={flag.key} />

        <div className="mt-6 inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-mist/60">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--emerald-glow)] opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--emerald-glow)]" />
          </span>
          Live ecosystem · we'll notify you the moment it opens
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Eyebrow chip
// ─────────────────────────────────────────────────────────────────────────────

function Eyebrow({ theme }: { theme: Theme }) {
  const Icon = theme.Icon;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="relative"
    >
      <div className="grid h-20 w-20 place-items-center rounded-3xl border border-[var(--emerald-glow)]/30 bg-gradient-to-br from-[var(--emerald-deep)]/40 to-[var(--gold)]/10 shadow-[0_30px_80px_-20px_color-mix(in_oklab,var(--emerald-glow)_40%,transparent)] backdrop-blur-xl">
        <motion.div
          animate={{ rotate: [0, 4, -4, 0], scale: [1, 1.04, 1] }}
          transition={{ duration: 5, repeat: 0, ease: "easeInOut" }}
        >
          <Icon className="h-9 w-9 text-pearl" strokeWidth={1.6} />
        </motion.div>
        <Lock className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full border border-[var(--gold)]/40 bg-onyx p-1 text-[var(--gold)]" />
      </div>
      <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.32em] text-[var(--gold-soft)]/80">
        {theme.eyebrow}
      </p>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Metallic text
// ─────────────────────────────────────────────────────────────────────────────

function MetallicText({
  children,
  accent,
}: {
  children: React.ReactNode;
  accent: Theme["accent"];
}) {
  const fill =
    accent === "gold"
      ? "linear-gradient(180deg, oklch(0.96 0.08 84) 0%, oklch(0.78 0.12 82) 55%, oklch(0.50 0.12 82) 100%)"
      : accent === "emerald"
        ? "linear-gradient(180deg, oklch(0.96 0.08 156) 0%, oklch(0.68 0.16 158) 55%, oklch(0.40 0.12 160) 100%)"
        : "linear-gradient(180deg, oklch(0.96 0.08 90) 0%, oklch(0.78 0.12 100) 40%, oklch(0.55 0.14 158) 100%)";
  return (
    <span
      style={{
        backgroundImage: fill,
        WebkitBackgroundClip: "text",
        backgroundClip: "text",
        color: "transparent",
        filter: "drop-shadow(0 6px 24px rgba(0,0,0,0.45))",
      }}
    >
      {children}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// XP progress
// ─────────────────────────────────────────────────────────────────────────────

type NextReward = { level: number; percent: number; label: string } | null;

function XpProgress({
  xp,
  level,
  next,
  etaDays,
}: {
  xp: number;
  level: number;
  next: NextReward;
  etaDays: number | null;
}) {
  // If user has no next reward, show their lifetime XP as a calm trophy bar.
  const nextLevel = next?.level ?? level;
  const span = Math.max(1, nextLevel - 1);
  const pct = Math.min(100, Math.max(4, ((level - 0) / span) * 100));
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.45 }}
      className="mt-7 w-full max-w-sm rounded-2xl border border-border/60 bg-card/40 p-4 backdrop-blur-xl"
    >
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em]">
        <span className="text-mist/70">
          Lv {level} · {xp.toLocaleString()} XP
        </span>
        <span className="text-[var(--gold-soft)]">
          {next ? `Lv ${next.level} → ${next.percent}% off` : "All tiers unlocked"}
        </span>
      </div>
      <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-pearl/5 ring-1 ring-inset ring-border/40">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.6 }}
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            background:
              "linear-gradient(90deg, var(--emerald-deep), var(--emerald-glow) 60%, var(--gold-soft))",
            boxShadow: "0 0 22px color-mix(in oklab, var(--emerald-glow) 60%, transparent)",
          }}
        />
        <motion.div
          aria-hidden
          className="absolute inset-y-0 w-1/3"
          initial={{ x: "-100%" }}
          animate={{ x: "300%" }}
          transition={{ duration: 3.2, repeat: 0, ease: "easeInOut", delay: 1.5 }}
          style={{
            background:
              "linear-gradient(90deg, transparent, color-mix(in oklab, var(--pearl) 60%, transparent), transparent)",
          }}
        />
      </div>
      <p className="mt-3 text-[11px] text-mist/80">
        {next
          ? etaDays != null && etaDays > 0
            ? `${next.level - level} ${next.level - level === 1 ? "level" : "levels"} away · ~${etaDays} days at your current pace.`
            : etaDays === 0
              ? "Ready to unlock — open Rewards to claim it."
              : `${next.level - level} ${next.level - level === 1 ? "level" : "levels"} away. Earn XP through sessions, attendance and Barakah streaks.`
          : "You've climbed every reward tier. Stay on the throne."}
      </p>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Teaser cards — adaptive to the user's current level
// ─────────────────────────────────────────────────────────────────────────────

type TeaserItem = { title: string; unlockLevel: number; Icon: typeof Trophy };

function tagFor(level: number, unlockLevel: number): string {
  if (level >= unlockLevel) return "Unlocked";
  const gap = unlockLevel - level;
  return `Lv ${unlockLevel} · ${gap} away`;
}

function TeaserGrid({ items, level }: { items: TeaserItem[]; level: number }) {
  return (
    <div className="mt-7 grid w-full max-w-sm grid-cols-3 gap-2">
      {items.map((it, i) => {
        const Icon = it.Icon;
        const unlocked = level >= it.unlockLevel;
        return (
          <motion.div
            key={it.title}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55 + i * 0.08, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4, scale: 1.02 }}
            className={cn(
              "group relative aspect-[3/4] overflow-hidden rounded-xl border p-3 backdrop-blur-xl",
              unlocked
                ? "border-[var(--gold)]/40 bg-gradient-to-b from-[var(--gold)]/15 to-card/40"
                : "border-border/60 bg-gradient-to-b from-card/70 to-card/30",
            )}
          >
            <div
              className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
              style={{
                background:
                  "radial-gradient(60% 80% at 50% 0%, color-mix(in oklab, var(--emerald-glow) 28%, transparent), transparent 70%)",
              }}
            />
            <div className="relative flex h-full flex-col">
              <div className="flex items-center justify-between">
                <Icon
                  className={cn("h-4 w-4", unlocked ? "text-[var(--gold-soft)]" : "text-pearl/90")}
                />
                {unlocked ? (
                  <DiamondIcon className="h-3 w-3 text-[var(--gold-soft)]" />
                ) : (
                  <Lock className="h-3 w-3 text-mist/60" />
                )}
              </div>
              <div className="mt-auto">
                <p
                  className={cn(
                    "text-[9px] font-semibold uppercase tracking-[0.2em]",
                    unlocked ? "text-emerald-glow" : "text-[var(--gold-soft)]/80",
                  )}
                >
                  {tagFor(level, it.unlockLevel)}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] font-bold text-pearl">{it.title}</p>
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

function StoreTeaserCards({ level }: { level: number }) {
  return (
    <TeaserGrid
      level={level}
      items={[
        { title: "Heritage Jersey", unlockLevel: 6, Icon: ShoppingBag },
        { title: "Captain Armband", unlockLevel: 12, Icon: Trophy },
        { title: "Limited Boots", unlockLevel: 20, Icon: Zap },
      ]}
    />
  );
}
function ClubsTeaserCards({ level }: { level: number }) {
  return (
    <TeaserGrid
      level={level}
      items={[
        { title: "Found Your Squad", unlockLevel: 3, Icon: Shield },
        { title: "Loyalty Ranks", unlockLevel: 12, Icon: Trophy },
        { title: "Crest Builder", unlockLevel: 20, Icon: DiamondIcon },
      ]}
    />
  );
}
function TournamentsTeaserCards({ level }: { level: number }) {
  return (
    <TeaserGrid
      level={level}
      items={[
        { title: "Cup Nights", unlockLevel: 6, Icon: Trophy },
        { title: "Knockout Bracket", unlockLevel: 12, Icon: Zap },
        { title: "Champion Crest", unlockLevel: 20, Icon: Shield },
      ]}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ETA breakdown — explains the prediction in plain numbers
// ─────────────────────────────────────────────────────────────────────────────

function EtaBreakdown({
  etaDays,
  lowDays,
  highDays,
  breakdown,
  rewardLevel,
}: {
  etaDays: number;
  lowDays: number | null;
  highDays: number | null;
  breakdown: {
    recentXp: number;
    recentDays: number;
    perDay: number;
    stddev: number;
    xpToNextReward: number;
  };
  rewardLevel: number;
}) {
  const [open, setOpen] = useState(false);
  const range =
    lowDays != null && highDays != null && highDays > lowDays
      ? Math.max(1, Math.round((highDays - lowDays) / 2))
      : null;
  const trendIcon = breakdown.stddev > breakdown.perDay * 0.6 ? TrendingDown : TrendingUp;
  const Trend = trendIcon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.55 }}
      className="mt-3 w-full max-w-sm overflow-hidden rounded-2xl border border-border/60 bg-card/40 backdrop-blur-xl"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-pearl/90 transition-colors hover:text-pearl"
        aria-expanded={open}
      >
        <span className="inline-flex items-center gap-2">
          <Info className="h-3.5 w-3.5 text-[var(--gold-soft)]" />
          How is ~{etaDays}d calculated?
        </span>
        <span className="text-[10px] font-medium text-mist/70">{open ? "Hide" : "Show"}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="px-4 pb-4 text-left text-[11.5px] leading-relaxed text-mist/90"
          >
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Stat
                label="Recent XP"
                value={`${breakdown.recentXp.toLocaleString()}`}
                sub={`last 14d`}
              />
              <Stat label="Active days" value={`${breakdown.recentDays}`} sub="with XP" />
              <Stat
                label="Pace"
                value={`${breakdown.perDay.toFixed(1)} XP/day`}
                sub="rolling avg"
              />
              <Stat
                label="Variability"
                value={`±${breakdown.stddev.toFixed(1)} XP`}
                sub="day-to-day"
                Icon={Trend}
              />
              <Stat
                label={`XP to Lv ${rewardLevel}`}
                value={`${breakdown.xpToNextReward.toLocaleString()}`}
                sub="reward gap"
              />
              <Stat
                label="Confidence"
                value={range ? `±${range}d` : "—"}
                sub={
                  lowDays != null && highDays != null
                    ? `${lowDays}–${highDays}d window`
                    : "needs more data"
                }
              />
            </div>
            <p className="mt-3 rounded-xl border border-border/40 bg-onyx/40 px-3 py-2 text-[10.5px] text-mist">
              <span className="text-pearl/90">Formula:</span>{" "}
              {breakdown.xpToNextReward.toLocaleString()} XP gap ÷ {breakdown.perDay.toFixed(1)}{" "}
              XP/day
              {" = "}
              <span className="font-semibold text-[var(--gold-soft)]">~{etaDays} days</span>
              {range && (
                <span className="text-mist/70">
                  {" "}
                  · range widens with day-to-day variability (±{range}d).
                </span>
              )}
            </p>
            <p className="mt-2 text-[10px] uppercase tracking-[0.18em] text-mist/60">
              Earn more on consecutive days to tighten the window.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Stat({
  label,
  value,
  sub,
  Icon,
}: {
  label: string;
  value: string;
  sub?: string;
  Icon?: typeof TrendingUp;
}) {
  return (
    <div className="rounded-xl border border-border/40 bg-onyx/30 px-3 py-2">
      <p className="flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-mist/70">
        {Icon ? <Icon className="h-3 w-3 text-[var(--gold-soft)]" /> : null}
        {label}
      </p>
      <p className="mt-0.5 text-[12.5px] font-bold text-pearl">{value}</p>
      {sub && <p className="text-[10px] text-mist/60">{sub}</p>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Back-to-tab control — restores the originating bottom tab
// ─────────────────────────────────────────────────────────────────────────────

function BackToTabButton({ featureKey }: { featureKey: FeatureKey }) {
  const [target, setTarget] = useState<{ path: string; label: string } | null>(null);

  useEffect(() => {
    // Read on mount (client-only). Exclude the locked feature itself so
    // we never bounce the user back to the same locked screen.
    import("@/lib/last-tab").then(({ getLastTab }) => {
      const t = getLastTab(featureKey);
      setTarget(t ?? { path: "/", label: "Home" });
    });
  }, [featureKey]);

  const label = target?.label ?? "Home";
  const path = target?.path ?? "/";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.55 }}
      className="mt-8 flex flex-col items-center gap-2"
    >
      <Link
        to={path as "/"}
        className="group inline-flex items-center gap-2 rounded-full border border-[var(--emerald-glow)]/40 bg-gradient-to-r from-[var(--emerald-deep)]/40 to-[var(--gold)]/15 px-6 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-pearl shadow-[0_18px_50px_-20px_color-mix(in_oklab,var(--emerald-glow)_60%,transparent)] backdrop-blur-xl transition-all hover:scale-[1.02] hover:from-[var(--emerald-deep)]/60 hover:to-[var(--gold)]/25"
      >
        <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
        Back to {label}
      </Link>
      <p className="text-[10px] uppercase tracking-[0.22em] text-mist/50">
        Restores your previous tab
      </p>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Scene backdrops — cinematic, theme-specific
// ─────────────────────────────────────────────────────────────────────────────

function SceneBackdrop({ scene }: { scene: Theme["scene"] }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-0 overflow-hidden">
      {/* Base stadium glow */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(70vmin 50vmin at 50% -10%, color-mix(in oklab, var(--emerald-glow) 18%, transparent), transparent 65%), radial-gradient(60vmin 40vmin at 50% 110%, color-mix(in oklab, var(--gold) 12%, transparent), transparent 65%)",
        }}
      />
      {/* Light rays / fog */}
      <motion.div
        className="absolute inset-0 opacity-40"
        animate={{ opacity: [0.25, 0.5, 0.25] }}
        transition={{ duration: 10, repeat: 0, ease: "easeInOut" }}
        style={{
          background:
            "conic-gradient(from 200deg at 50% 0%, transparent 0deg, color-mix(in oklab, var(--emerald-glow) 12%, transparent) 30deg, transparent 60deg, color-mix(in oklab, var(--gold) 8%, transparent) 110deg, transparent 160deg)",
          filter: "blur(40px)",
        }}
      />

      <FloatingParticles />
      {scene === "store" && <StoreFloaters />}
      {scene === "clubs" && <ClubsFloaters />}
      {scene === "tournaments" && <TournamentsFloaters />}

      {/* Vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,color-mix(in_oklab,var(--onyx)_85%,transparent)_100%)]" />
    </div>
  );
}

function FloatingParticles() {
  // XP / energy particles drifting upward.
  const particles = Array.from({ length: 18 });
  return (
    <div className="absolute inset-0">
      {particles.map((_, i) => {
        const left = (i * 53) % 100;
        const dur = 8 + ((i * 7) % 10);
        const delay = (i * 0.4) % 6;
        const size = 2 + ((i * 3) % 4);
        const gold = i % 3 === 0;
        return (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{
              left: `${left}%`,
              bottom: "-10px",
              width: size,
              height: size,
              background: gold
                ? "color-mix(in oklab, var(--gold-soft) 80%, transparent)"
                : "color-mix(in oklab, var(--emerald-glow) 80%, transparent)",
              boxShadow: gold ? "0 0 8px var(--gold)" : "0 0 8px var(--emerald-glow)",
            }}
            animate={{
              y: [-0, -700],
              opacity: [0, 1, 0],
              x: [0, (i % 2 === 0 ? 1 : -1) * 30, 0],
            }}
            transition={{ duration: dur, delay, repeat: 0, ease: "easeInOut" }}
          />
        );
      })}
    </div>
  );
}

function FloatingGlyph({
  delay,
  duration,
  startLeft,
  startTop,
  size,
  rotate,
  children,
}: {
  delay: number;
  duration: number;
  startLeft: string;
  startTop: string;
  size: number;
  rotate: number;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      className="absolute"
      style={{ left: startLeft, top: startTop, width: size, height: size }}
      initial={{ opacity: 0, rotate }}
      animate={{
        opacity: [0, 0.45, 0.6, 0.45, 0],
        y: [0, -40, 10, -30, 0],
        x: [0, 20, -10, 15, 0],
        rotate: [rotate, rotate + 25, rotate - 15, rotate + 10, rotate],
      }}
      transition={{ duration, delay, repeat: 0, ease: "easeInOut" }}
    >
      {children}
    </motion.div>
  );
}

function StoreFloaters() {
  // Floating premium product silhouettes: cart, jersey, ball
  const Cart = () => (
    <div className="grid h-full w-full place-items-center rounded-2xl border border-[var(--gold)]/20 bg-gradient-to-br from-[var(--gold)]/15 to-transparent backdrop-blur-md">
      <ShoppingBag className="h-1/2 w-1/2 text-[var(--gold-soft)]" />
    </div>
  );
  const Jersey = () => (
    <div className="grid h-full w-full place-items-center rounded-2xl border border-[var(--emerald-glow)]/25 bg-gradient-to-br from-[var(--emerald-glow)]/15 to-transparent backdrop-blur-md">
      <Shield className="h-1/2 w-1/2 text-[var(--emerald-glow)]" />
    </div>
  );
  const Ball = () => (
    <motion.div
      className="grid h-full w-full place-items-center rounded-full border border-pearl/15 bg-gradient-to-br from-pearl/10 to-transparent backdrop-blur-md"
      animate={{ rotate: 360 }}
      transition={{ duration: 14, repeat: 0, ease: "linear" }}
    >
      <span className="font-display text-pearl/70" style={{ fontSize: "60%" }}>
        ⚽
      </span>
    </motion.div>
  );
  return (
    <>
      <FloatingGlyph delay={0} duration={14} startLeft="6%" startTop="14%" size={64} rotate={-8}>
        <Cart />
      </FloatingGlyph>
      <FloatingGlyph delay={2} duration={18} startLeft="78%" startTop="22%" size={72} rotate={6}>
        <Jersey />
      </FloatingGlyph>
      <FloatingGlyph delay={4} duration={16} startLeft="14%" startTop="68%" size={56} rotate={3}>
        <Ball />
      </FloatingGlyph>
      <FloatingGlyph delay={1.5} duration={20} startLeft="68%" startTop="74%" size={60} rotate={-4}>
        <Cart />
      </FloatingGlyph>
      <FloatingGlyph delay={3} duration={22} startLeft="44%" startTop="50%" size={80} rotate={10}>
        <Jersey />
      </FloatingGlyph>
      {/* Lightning strikes */}
      <Lightning />
    </>
  );
}

function ClubsFloaters() {
  const Crest = () => (
    <div className="grid h-full w-full place-items-center rounded-2xl border border-[var(--emerald-glow)]/30 bg-[var(--emerald-deep)]/30 backdrop-blur-md">
      <Shield className="h-1/2 w-1/2 text-[var(--emerald-glow)]" />
    </div>
  );
  return (
    <>
      <FloatingGlyph delay={0} duration={16} startLeft="10%" startTop="18%" size={70} rotate={-5}>
        <Crest />
      </FloatingGlyph>
      <FloatingGlyph delay={2} duration={20} startLeft="74%" startTop="26%" size={64} rotate={6}>
        <Crest />
      </FloatingGlyph>
      <FloatingGlyph delay={4} duration={18} startLeft="20%" startTop="70%" size={58} rotate={3}>
        <Crest />
      </FloatingGlyph>
      <FloatingGlyph delay={1} duration={24} startLeft="60%" startTop="60%" size={84} rotate={-8}>
        <Crest />
      </FloatingGlyph>
      <Lightning />
    </>
  );
}

function TournamentsFloaters() {
  const Cup = () => (
    <div className="grid h-full w-full place-items-center rounded-2xl border border-[var(--gold)]/30 bg-gradient-to-br from-[var(--gold)]/20 to-transparent backdrop-blur-md">
      <Trophy className="h-1/2 w-1/2 text-[var(--gold-soft)]" />
    </div>
  );
  return (
    <>
      <FloatingGlyph delay={0} duration={18} startLeft="8%" startTop="20%" size={72} rotate={-6}>
        <Cup />
      </FloatingGlyph>
      <FloatingGlyph delay={3} duration={22} startLeft="72%" startTop="28%" size={64} rotate={6}>
        <Cup />
      </FloatingGlyph>
      <FloatingGlyph delay={1.5} duration={20} startLeft="22%" startTop="72%" size={58} rotate={4}>
        <Cup />
      </FloatingGlyph>
      <FloatingGlyph delay={5} duration={24} startLeft="62%" startTop="62%" size={82} rotate={-9}>
        <Cup />
      </FloatingGlyph>
      <Lightning gold />
    </>
  );
}

function Lightning({ gold = false }: { gold?: boolean }) {
  return (
    <motion.div
      className="absolute inset-x-0 top-0 h-1/2"
      animate={{ opacity: [0, 0, 0.55, 0, 0, 0.4, 0] }}
      transition={{ duration: 7, repeat: 0, times: [0, 0.4, 0.42, 0.45, 0.7, 0.72, 1] }}
      style={{
        background: gold
          ? "linear-gradient(180deg, color-mix(in oklab, var(--gold-soft) 35%, transparent), transparent 70%)"
          : "linear-gradient(180deg, color-mix(in oklab, var(--emerald-glow) 35%, transparent), transparent 70%)",
        filter: "blur(2px)",
      }}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Suppression chip — explains why an ETA-shift toast was silently skipped
// ─────────────────────────────────────────────────────────────────────────────

function SuppressionChip({
  reason,
  deltaDays,
}: {
  reason: NonNullable<ToastSuppressionReason>;
  deltaDays: number;
}) {
  const abs = Math.abs(deltaDays);
  const direction = deltaDays < 0 ? "faster" : "further";
  const config: Record<
    NonNullable<ToastSuppressionReason>,
    { Icon: typeof Moon; label: string; sub: string }
  > = {
    "quiet-hours": {
      Icon: Moon,
      label: "Quiet hours",
      sub: `Toast for a ${abs}d ${direction} shift was held back.`,
    },
    "reduced-motion": {
      Icon: EyeOff,
      label: "Reduced motion",
      sub: `Toast for a ${abs}d ${direction} shift was hidden.`,
    },
    off: {
      Icon: BellOff,
      label: "Toasts off",
      sub: `ETA moved ${abs}d ${direction} — silent per your settings.`,
    },
    "below-threshold": {
      Icon: BellOff,
      label: "Below threshold",
      sub: `Shift of ${abs}d didn't meet your alert threshold.`,
    },
  };
  const { Icon, label, sub } = config[reason];
  return (
    <Link
      to="/rewards"
      aria-label={`Notification skipped — ${label}. Open notification settings.`}
      className="mt-2 inline-flex items-center gap-2 rounded-full border border-border/60 bg-onyx/40 px-3 py-1 text-[10px] font-medium text-mist/80 backdrop-blur-xl transition hover:border-emerald-glow/40 hover:text-pearl"
    >
      <Icon className="h-3 w-3 text-mist" />
      <span className="font-bold uppercase tracking-[0.18em] text-pearl/90">{label}</span>
      <span className="text-mist/70 normal-case tracking-normal">· {sub}</span>
    </Link>
  );
}
