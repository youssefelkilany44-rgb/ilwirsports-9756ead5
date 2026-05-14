/**
 * PremiumSessionCard — ILWIR session card.
 *
 * Mixes the structural clarity of a clean booking-style card (emoji-rich
 * title, slots-left pill, distance, tag chips) with the energetic ILWIR
 * dark surface (gold capacity gradient, prayer-break banner, big CTA).
 *
 * Tapping the card or the primary CTA always navigates to the session
 * detail screen, where the user submits a Request to Join. The card itself
 * never joins inline — joining is single-source-of-truth on the detail
 * page so optimistic state, dua confirmation, and waitlist all stay in
 * one place.
 *
 * Realtime joined-count keeps the "X left" pill, slots-left label, and
 * progress bar in sync as players join from any device.
 */
import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Variants,
} from "framer-motion";
import {
  MapPin,
  Clock,
  Users,
  Flame,
  Lock,
  Shield,
  Repeat,
  Moon,
  Crown,
  ChevronDown,
  Sparkles,
  ChevronRight,
  Calendar,
  Zap,
  Wand2,
  Link2,
  Camera,
  ArrowRight,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { getSportMeta } from "@/lib/allowed-sports";
import { supabase } from "@/integrations/supabase/client";
import { computeCapacity, nextBackoffMs } from "@/lib/capacity";
import { track } from "@/lib/analytics";
import { formatDistance, useDistanceStore } from "@/lib/distance";
import { useGeoStore } from "@/lib/geo";
import { AccessBadge } from "@/components/sessions/AccessBadge";
import { AccessChip } from "@/components/sessions/AccessChip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type PremiumSession = {
  id: string;
  title: string;
  description?: string | null;
  start_at: string;
  end_at?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  capacity: number;
  joined_count?: number | null;
  fee_cents?: number | null;
  currency?: string | null;
  visibility?: "public" | "private" | "club" | "unlisted" | null;
  min_skill?: "beginner" | "intermediate" | "advanced" | "pro" | null;
  gender?: "any" | "male" | "female" | null;
  status?: string | null;
  recurrence_rule?: string | null;
  prayer_break?: boolean | null;
  tags?: string[] | null;
  distance_km?: number | null;
  host_name?: string | null;
  host_avatar_url?: string | null;
  is_host?: boolean | null;
  ai_pick?: boolean | null;
  ai_reason?: string | null;
  energy?: "hot" | "buzzing" | "warm" | "quiet" | null;
  game_template?: "casual" | "king_stay" | "league" | "mini_playoff" | null;
  min_games_per_team?: number | null;
  include_host?: boolean | null;
  play_format?: string | null;
  photographer?: boolean | null;
  sports?: { name?: string | null; slug?: string | null } | null;
  /** Current viewer's participant status, when known (from "my sessions"). */
  _my_part_status?: string | null;
};

type Tone = "emerald" | "gold" | "sky" | "rose" | "violet" | "amber" | "cyan" | "lime";

const TONE: Record<Tone, { core: string; glow: string; soft: string; ink: string }> = {
  emerald: { core: "oklch(0.68 0.16 158)", glow: "oklch(0.82 0.17 156)", soft: "oklch(0.82 0.17 156 / 0.18)", ink: "oklch(0.96 0.02 156)" },
  gold:    { core: "oklch(0.78 0.12 82)",  glow: "oklch(0.88 0.10 84)",  soft: "oklch(0.86 0.10 84 / 0.18)",  ink: "oklch(0.18 0.02 80)"  },
  sky:     { core: "oklch(0.72 0.13 230)", glow: "oklch(0.85 0.13 225)", soft: "oklch(0.82 0.13 230 / 0.18)", ink: "oklch(0.96 0.02 225)" },
  rose:    { core: "oklch(0.70 0.18 18)",  glow: "oklch(0.84 0.16 18)",  soft: "oklch(0.82 0.16 18 / 0.18)",  ink: "oklch(0.96 0.02 18)"  },
  violet:  { core: "oklch(0.65 0.20 295)", glow: "oklch(0.80 0.18 295)", soft: "oklch(0.78 0.18 295 / 0.18)", ink: "oklch(0.96 0.02 295)" },
  amber:   { core: "oklch(0.78 0.16 65)",  glow: "oklch(0.88 0.14 78)",  soft: "oklch(0.86 0.14 70 / 0.20)",  ink: "oklch(0.18 0.02 70)"  },
  cyan:    { core: "oklch(0.72 0.13 200)", glow: "oklch(0.85 0.13 198)", soft: "oklch(0.82 0.13 200 / 0.18)", ink: "oklch(0.96 0.02 200)" },
  lime:    { core: "oklch(0.80 0.18 130)", glow: "oklch(0.88 0.18 130)", soft: "oklch(0.85 0.18 130 / 0.18)", ink: "oklch(0.18 0.02 130)" },
};

// Sport-specific visual personality applied on top of the unified ILWIR
// base style. Tweaks glow intensity, CTA pulse tempo and a subtle accent
// flag (neon = futsal, bold = basketball, light = badminton, energetic =
// football). All other sports fall back to the calm default.
type Personality = {
  glow: number; // multiplier for outer card glow
  pulseDur: number; // CTA arrow halo duration (s)
  accent?: "neon" | "bold" | "light" | "energetic";
};
const SPORT_PERSONALITY: Record<string, Personality> = {
  Football:   { glow: 1.25, pulseDur: 1.4, accent: "energetic" },
  Basketball: { glow: 1.45, pulseDur: 1.6, accent: "bold" },
  Badminton:  { glow: 0.7,  pulseDur: 2.4, accent: "light" },
  Futsal:     { glow: 1.6,  pulseDur: 1.15, accent: "neon" },
};

const SPORT_MOTION: Record<string, Variants> = {
  Football:        { idle: { rotate: 0 },  hover: { rotate: 360, transition: { duration: 1.4, ease: "easeInOut" } } },
  Futsal:          { idle: { rotate: 0 },  hover: { rotate: -360, transition: { duration: 1.2, ease: "easeInOut" } } },
  Basketball:      { idle: { y: 0 },       hover: { y: [0, -6, 0, -3, 0], transition: { duration: 0.9, ease: "easeOut" } } },
  Volleyball:      { idle: { y: 0 },       hover: { y: [0, -8, 0], transition: { duration: 0.7 } } },
  Badminton:       { idle: { rotate: 0 },  hover: { rotate: [0, -18, 18, -10, 0], transition: { duration: 0.9 } } },
  Tennis:          { idle: { x: 0 },       hover: { x: [0, -4, 4, -2, 0], transition: { duration: 0.7 } } },
  Padel:           { idle: { x: 0 },       hover: { x: [0, 4, -4, 2, 0], transition: { duration: 0.7 } } },
  Pickleball:      { idle: { rotate: 0 },  hover: { rotate: [0, 12, -8, 4, 0], transition: { duration: 0.7 } } },
  Netball:         { idle: { scale: 1 },   hover: { scale: [1, 1.18, 0.96, 1.08, 1], transition: { duration: 0.7 } } },
  Cricket:         { idle: { rotate: 0 },  hover: { rotate: [0, -25, 0], transition: { duration: 0.6 } } },
  Rugby:           { idle: { rotate: 0 },  hover: { rotate: [0, 25, -10, 0], transition: { duration: 0.7 } } },
  "Sepak Takraw":  { idle: { rotate: 0 },  hover: { rotate: 360, transition: { duration: 1.6, ease: "easeInOut" } } },
  "Table Tennis":  { idle: { x: 0 },       hover: { x: [0, -6, 6, -3, 3, 0], transition: { duration: 0.6 } } },
  Running:         { idle: { x: 0 },       hover: { x: [0, 4, 0], transition: { duration: 0.5, repeat: 1 } } },
  Cycling:         { idle: { rotate: 0 },  hover: { rotate: 360, transition: { duration: 1.0, ease: "linear" } } },
  Swimming:        { idle: { y: 0 },       hover: { y: [0, -3, 3, -2, 0], transition: { duration: 0.9 } } },
  Hiking:          { idle: { rotate: 0 },  hover: { rotate: [0, -10, 10, 0], transition: { duration: 0.8 } } },
  "Gym/Fitness":   { idle: { scale: 1 },   hover: { scale: [1, 1.18, 1], transition: { duration: 0.5, repeat: 1 } } },
  Esports:         { idle: { rotate: 0 },  hover: { rotate: [0, -8, 8, -4, 0], transition: { duration: 0.6 } } },
};

import {
  formatDate as fmtDate,
  formatTime as fmtTime,
  formatTimeZone,
  formatRelativeStart as relativeStart,
} from "@/lib/format-datetime";


export function PremiumSessionCard({
  s,
  highlighted = false,
  variant = "list",
  innerRef,
  isPast = false,
}: {
  s: PremiumSession;
  highlighted?: boolean;
  variant?: "list" | "carousel";
  innerRef?: React.Ref<HTMLDivElement>;
  /** Past or cancelled session — joining/waitlist actions are disabled. */
  isPast?: boolean;
}) {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const meta = getSportMeta(s.sports?.name ?? null);
  // Card-level tone overrides so visually-similar pitch sports don't share a
  // palette. Futsal gets a distinct cyan card while Football keeps emerald.
  const sportName = s.sports?.name ?? "";
  const CARD_TONE_OVERRIDES: Record<string, Tone> = {
    Futsal: "cyan",
  };
  const tone = (CARD_TONE_OVERRIDES[sportName] ?? meta?.tone ?? "emerald") as Tone;
  const palette = TONE[tone];
  const emoji = meta?.emoji ?? "🏆";
  const sportVariants = SPORT_MOTION[sportName];
  const persona: Personality = SPORT_PERSONALITY[sportName] ?? { glow: 1, pulseDur: 1.8 };
  const [swipeProgress, setSwipeProgress] = React.useState(0);

  // Distance preferences + GPS area for the right-aligned distance pill.
  const distUnit = useDistanceStore((s) => s.unit);
  const distPrecision = useDistanceStore((s) => s.precision);
  const area = useGeoStore((g) => g.area);
  const distanceLabel =
    formatDistance(s.distance_km ?? null, {
      unit: distUnit,
      precision: distPrecision,
      away: true,
    }) ?? area ?? "Nearby";

  // Realtime joined count -----------------------------------------------------
  // Track count + loading + error + subscription health so the capacity row
  // never gets stuck on a stale value and surfaces a retry path.
  const initialCount = typeof s.joined_count === "number" ? s.joined_count : null;
  const [liveCount, setLiveCount] = React.useState<number | null>(initialCount);
  const [capLoading, setCapLoading] = React.useState<boolean>(initialCount === null);
  const [capError, setCapError] = React.useState<string | null>(null);
  const [subStatus, setSubStatus] = React.useState<"idle" | "joining" | "live" | "error">("idle");
  const [refreshNonce, setRefreshNonce] = React.useState(0);
  const [retryAttempt, setRetryAttempt] = React.useState(0);
  const [nextRetryAt, setNextRetryAt] = React.useState<number | null>(null);
  const lastReportedStatusRef = React.useRef<string | null>(null);

  // Sync prop -> state when the parent gives us a fresh count.
  React.useEffect(() => {
    if (typeof s.joined_count === "number") {
      setLiveCount(s.joined_count);
      setCapLoading(false);
    }
  }, [s.joined_count]);

  const fetchCount = React.useCallback(async () => {
    try {
      setCapError(null);
      const { count, error } = await supabase
        .from("session_participants")
        .select("id", { count: "exact", head: true })
        .eq("session_id", s.id)
        .eq("status", "joined");
      if (error) throw error;
      if (typeof count === "number") {
        setLiveCount(count);
        setCapLoading(false);
        track("session_card.capacity_refresh", {
          session_id: s.id,
          count,
          source: "fetch",
          __dedupe_key: `cap-fetch:${s.id}:${count}`,
          __dedupe_ms: 800,
        });
      }
    } catch (e: any) {
      const msg = e?.message ?? "Could not load capacity";
      setCapError(msg);
      setCapLoading(false);
      track("session_card.capacity_fetch_error", { session_id: s.id, message: msg });
    }
  }, [s.id]);

  // Helper: report subscription status change exactly once per transition.
  const reportSub = React.useCallback(
    (status: "live" | "offline" | "error" | "joining", extra?: Record<string, unknown>) => {
      if (lastReportedStatusRef.current === status) return;
      lastReportedStatusRef.current = status;
      track("session_card.capacity_sub_status", {
        session_id: s.id,
        status,
        ...(extra ?? {}),
      });
    },
    [s.id],
  );

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    setSubStatus("joining");
    reportSub("joining", { attempt: retryAttempt });

    // Always fetch a fresh count on mount/refresh — don't trust stale props.
    fetchCount();

    const ch = supabase
      .channel(`sp:${s.id}:${refreshNonce}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "session_participants", filter: `session_id=eq.${s.id}` },
        () => {
          if (!cancelled) fetchCount();
        },
      )
      .subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") {
          setSubStatus("live");
          setCapError(null);
          setRetryAttempt(0);
          setNextRetryAt(null);
          reportSub("live");
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setSubStatus("error");
          setCapError("Live updates disconnected");
          reportSub("error", { reason: status });
        }
      });
    return () => {
      cancelled = true;
      supabase.removeChannel(ch);
    };
  }, [s.id, refreshNonce, fetchCount, reportSub, retryAttempt]);

  // Backoff retry: when the channel errors, schedule another reconnect
  // attempt using `nextBackoffMs` and surface the wait time so the UI can
  // show "retrying in Ns".
  React.useEffect(() => {
    if (subStatus !== "error") return;
    const delay = nextBackoffMs(retryAttempt);
    const target = Date.now() + delay;
    setNextRetryAt(target);
    track("session_card.capacity_retry_scheduled", {
      session_id: s.id,
      attempt: retryAttempt + 1,
      delay_ms: delay,
    });
    const t = window.setTimeout(() => {
      setRetryAttempt((n) => n + 1);
      setRefreshNonce((n) => n + 1);
    }, delay);
    return () => window.clearTimeout(t);
  }, [subStatus, retryAttempt, s.id]);

  // Tick every second while waiting on a retry so the countdown updates.
  const [, forceTick] = React.useState(0);
  React.useEffect(() => {
    if (subStatus !== "error" || nextRetryAt === null) return;
    const t = window.setInterval(() => forceTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [subStatus, nextRetryAt]);

  const handleRefreshCapacity = React.useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setCapLoading(liveCount === null);
      setCapError(null);
      setRetryAttempt(0);
      setNextRetryAt(null);
      track("session_card.capacity_manual_refresh", { session_id: s.id });
      // Bump nonce to also re-establish the realtime channel and re-fetch.
      setRefreshNonce((n) => n + 1);
    },
    [liveCount, s.id],
  );

  // Derived numbers via shared pure helper (unit-tested separately).
  const capacityState = computeCapacity({ capacity: s.capacity, joinedCount: liveCount });
  const { hasCapacity, total, rawTaken, taken, remaining, pct, full, almostFull, oversold } = capacityState;

  const retrySecondsLeft =
    subStatus === "error" && nextRetryAt !== null
      ? Math.max(0, Math.ceil((nextRetryAt - Date.now()) / 1000))
      : 0;

  const startMs = new Date(s.start_at).getTime();
  const minsToStart = Math.round((startMs - Date.now()) / 60000);
  const isLive = startMs - Date.now() <= 90 * 60 * 1000 && startMs - Date.now() > -3600 * 1000;

  // Energy: hot (live or fast-filling soon), buzzing (>=60% full), warm (>=30%), quiet
  const energy: "hot" | "buzzing" | "warm" | "quiet" =
    s.energy ??
    (isLive || (pct >= 50 && minsToStart < 180)
      ? "hot"
      : pct >= 60
        ? "buzzing"
        : pct >= 30
          ? "warm"
          : "quiet");
  const energyMeta: Record<typeof energy, { label: string; bg: string; fg: string; pulse?: boolean }> = {
    hot:     { label: "Hot",     bg: "color-mix(in oklab, oklch(0.70 0.20 25) 22%, transparent)", fg: "oklch(0.88 0.15 25)", pulse: true },
    buzzing: { label: "Buzzing", bg: "color-mix(in oklab, var(--gold) 18%, transparent)",          fg: "var(--gold)" },
    warm:    { label: "Warm",    bg: "var(--card-soft)",                                            fg: "var(--card-glow)" },
    quiet:   { label: "Chill",   bg: "var(--surface-glass)",                                        fg: "var(--mist)" },
  } as const;
  const eMeta = energyMeta[energy];

  const fee = (s.fee_cents ?? 0) > 0
    ? `${s.currency ?? "MYR"} ${((s.fee_cents ?? 0) / 100).toFixed(2)}`
    : "Free";
  const venueName = s.venue_name?.trim() || s.venue_address?.split(",")[0]?.trim() || "Venue TBD";

  // Slots-left pill tone shifts as the session fills.
  const slotsTone = full
    ? { bg: "color-mix(in oklab, oklch(0.65 0.20 25) 22%, transparent)", fg: "oklch(0.85 0.15 22)" }
    : almostFull
      ? { bg: "color-mix(in oklab, var(--gold) 18%, transparent)", fg: "var(--gold)" }
      : { bg: "var(--card-soft)", fg: "var(--card-glow)" };

  const isPrivateOrClub = s.visibility === "private" || s.visibility === "club";

  // UI state ------------------------------------------------------------------
  

  const open = () => {
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: s.id } });
  };
  const styleVars = {
    "--card-core": palette.core,
    "--card-glow": palette.glow,
    "--card-soft": palette.soft,
    "--card-ink": palette.ink,
  } as React.CSSProperties;

  // Tag chips list (template, min-games, host, skill, gender, then free tags).
  const chipList: Array<{ label: string; hint: string; tone?: "muted" | "skill" | "gender" | "template" | "host" }> = [];
  const TEMPLATE_LABEL: Record<string, string> = {
    casual: "Casual",
    king_stay: "King Stay",
    league: "League",
    mini_playoff: "Mini Playoff",
  };
  const TEMPLATE_HINT: Record<string, string> = {
    casual: "Casual run — relaxed pace, friendly play.",
    king_stay: "King-stay format — winning team holds the court.",
    league: "League match — counts toward standings.",
    mini_playoff: "Mini-playoff — short bracket with a winner.",
  };
  if (s.game_template && TEMPLATE_LABEL[s.game_template]) {
    chipList.push({
      label: TEMPLATE_LABEL[s.game_template],
      hint: TEMPLATE_HINT[s.game_template] ?? "Game format for this session.",
      tone: "template",
    });
  }
  if (s.play_format) {
    chipList.push({
      label: s.play_format,
      hint: `Play format: ${s.play_format} (players per side).`,
      tone: "template",
    });
  }
  if (s.min_games_per_team && s.min_games_per_team > 0) {
    chipList.push({
      label: `Min ${s.min_games_per_team} ${s.min_games_per_team === 1 ? "Game" : "Games"}/Team`,
      hint: `Each team is guaranteed at least ${s.min_games_per_team} game${s.min_games_per_team === 1 ? "" : "s"}.`,
      tone: "muted",
    });
  }
  const SKILL_HINT: Record<string, string> = {
    beginner: "Beginner-friendly — new players welcome.",
    intermediate: "Intermediate level — some experience expected.",
    advanced: "Advanced — confident, experienced players.",
    pro: "Pro level — competitive, high-tempo play.",
  };
  chipList.push({
    label: s.min_skill ? cap(s.min_skill) : "All Levels",
    hint: s.min_skill ? SKILL_HINT[s.min_skill] ?? "Recommended skill level." : "Open to all skill levels.",
    tone: "skill",
  });
  if (s.gender === "male") chipList.push({ label: "Men Only", hint: "This session is for men only.", tone: "gender" });
  else if (s.gender === "female") chipList.push({ label: "Women Only", hint: "This session is for women only.", tone: "gender" });
  else chipList.push({ label: "Mixed", hint: "Mixed — open to all genders.", tone: "gender" });
  for (const t of (s.tags ?? [])) chipList.push({ label: t, hint: `Tag added by host: ${t}.`, tone: "muted" });

  return (
    <motion.div
      ref={innerRef as any}
      whileHover="hover"
      initial="idle"
      animate="idle"
      whileTap={tap}
      transition={transitions.spring}
      style={{
        ...styleVars,
        boxShadow: persona.glow > 1
          ? `0 ${10 * persona.glow}px ${28 * persona.glow}px -18px color-mix(in oklab, var(--card-glow) ${Math.round(40 * persona.glow)}%, transparent)`
          : undefined,
      }}
      data-testid="premium-session-card"
      data-sport-accent={persona.accent ?? "calm"}
      drag={!isPast && !reduce ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={{ left: 0, right: 0.45, top: 0, bottom: 0 }}
      dragSnapToOrigin
      onDrag={(_, info) => {
        if (info.offset.x > 0) setSwipeProgress(Math.min(1, info.offset.x / 100));
      }}
      onDragEnd={(_, info) => {
        setSwipeProgress(0);
        if (info.offset.x > 70 || info.velocity.x > 500) open();
      }}
      className={cn(
        "group relative block overflow-hidden rounded-[var(--radius-card)] border bg-card shadow-depth-1 outline-none transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:shadow-depth-2 focus-within:ring-2 focus-within:ring-[color:var(--card-glow)] focus-within:ring-offset-2 focus-within:ring-offset-background",
        !isPast && !reduce && "touch-pan-y cursor-grab active:cursor-grabbing",
        persona.accent === "neon" && "[--card-glow-boost:1.4]",
        variant === "carousel" && "min-w-[300px] snap-start",
        highlighted
          ? "ring-2 ring-[color:var(--card-glow)] [border-color:color-mix(in_oklab,var(--card-glow)_55%,transparent)]"
          : "border-border hover:[border-color:color-mix(in_oklab,var(--card-core)_45%,transparent)]",
      )}
    >
      {/* Stadium ambience */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          background:
            "radial-gradient(120% 80% at 100% 0%, color-mix(in oklab, var(--card-core) 22%, transparent) 0%, transparent 55%), radial-gradient(80% 60% at 0% 100%, color-mix(in oklab, var(--card-glow) 14%, transparent) 0%, transparent 60%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-10 -top-10 h-24 -rotate-12 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, color-mix(in oklab, var(--card-glow) 28%, transparent) 50%, transparent 100%)",
          filter: "blur(20px)",
        }}
      />

      {!isPast && !reduce && swipeProgress > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4"
          style={{ opacity: swipeProgress }}
        >
          <span
            className="grid h-10 w-10 place-items-center rounded-full"
            style={{
              background: "linear-gradient(135deg, var(--card-core), var(--card-glow))",
              color: "oklch(0.14 0.02 160)",
              transform: `scale(${0.8 + swipeProgress * 0.4})`,
              boxShadow: `0 0 ${20 * swipeProgress}px color-mix(in oklab, var(--card-glow) 60%, transparent)`,
            }}
          >
            <ArrowRight className="h-5 w-5" />
          </span>
        </div>
      )}

      <div className="relative p-3.5">
        {/* Header row: medallion + title block + slots pill */}
        <div className="flex items-start gap-2.5">
          <motion.div
            variants={reduce ? undefined : sportVariants}
            className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-lg will-change-transform"
            style={{
              background:
                "linear-gradient(135deg, color-mix(in oklab, var(--card-core) 28%, transparent), color-mix(in oklab, var(--card-glow) 18%, transparent))",
              boxShadow:
                "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 30%, transparent), 0 8px 24px -12px color-mix(in oklab, var(--card-core) 60%, transparent)",
            }}
          >
            <span className="drop-shadow-sm" aria-hidden>{emoji}</span>
            {isLive && (
              <span
                aria-hidden
                className="absolute -right-1 -top-1 h-3 w-3 rounded-full"
                style={{ background: "var(--card-glow)", boxShadow: "0 0 0 3px var(--card-soft)" }}
              >
                <span className="absolute inset-0 animate-ping rounded-full" style={{ background: "var(--card-glow)" }} />
              </span>
            )}
          </motion.div>

          <div className="min-w-0 flex-1">
            {/* Photo-1 style emoji-rich title line */}
            <div className="flex flex-wrap items-center gap-1.5">
              {s.ai_pick && (
                <motion.span
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={transitions.spring}
                  aria-label="AI recommended for you"
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em]"
                  style={{
                    background: "linear-gradient(135deg, color-mix(in oklab, var(--gold) 28%, transparent), color-mix(in oklab, var(--card-glow) 24%, transparent))",
                    color: "var(--gold)",
                    boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--gold) 40%, transparent)",
                  }}
                >
                  <Wand2 className="h-2.5 w-2.5" /> AI Pick
                </motion.span>
              )}
            </div>
            <h3 className="mt-1 font-display text-[15px] font-bold leading-tight text-pearl">
              <span aria-hidden className="mr-1">{emoji}</span>
              <span className="truncate">{s.title}</span>
            </h3>
            <p className="mt-1 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mist">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
                {fmtDate(s.start_at)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
                {fmtTime(s.start_at)}
                {s.end_at ? ` – ${fmtTime(s.end_at)}` : ""}
                <span className="ml-1 text-[10px] text-mist/60">{formatTimeZone(s.start_at)}</span>
              </span>
              <span className="text-[10px] uppercase tracking-[0.2em] text-mist/70">{relativeStart(s.start_at)}</span>
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <span
              className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold tabular-nums text-mist"
              aria-label={`${taken} of ${total} joined`}
            >
              {taken}/{total}
            </span>
            <motion.span
              key={`left-${remaining}-${full ? "f" : "o"}`}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={transitions.spring}
              className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em]"
              style={{ background: slotsTone.bg, color: slotsTone.fg }}
              aria-live="polite"
              aria-atomic="true"
              aria-label={full ? "Session full" : `${remaining} slots left`}
            >
              {full ? "Full" : `${remaining} left`}
            </motion.span>
          </div>
        </div>

        {/* Sport · Venue · Host row */}
        <div className="mt-2.5 space-y-1 text-[11px] text-mist">
          <p className="flex items-center gap-2">
            <span className="font-semibold text-pearl/80">{s.sports?.name ?? "Sport"}</span>
            <span className="text-mist/60">·</span>
            <span className="inline-flex min-w-0 flex-1 items-center gap-1 truncate" aria-label={`Location ${venueName}`}>
              <MapPin className="h-3 w-3 shrink-0" style={{ color: "var(--card-glow)" }} />
              <span className="truncate font-medium text-pearl/90">{venueName}</span>
            </span>
            <span
              data-testid="card-distance"
              className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]"
              style={{
                background: "color-mix(in oklab, var(--card-core) 14%, transparent)",
                color: "var(--card-glow)",
                boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 28%, transparent)",
              }}
              aria-label={distanceLabel}
            >
              {distanceLabel}
              <ChevronRight className="h-3 w-3" />
            </span>
          </p>
          {s.host_name && (
            <p className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-mist">
              {s.host_avatar_url ? (
                <img
                  src={s.host_avatar_url}
                  alt=""
                  className="h-4 w-4 rounded-full object-cover ring-1 ring-[color:var(--card-glow)]/40"
                />
              ) : (
                <span
                  aria-hidden
                  className="grid h-4 w-4 place-items-center rounded-full text-[8px] font-bold"
                  style={{ background: "var(--card-soft)", color: "var(--card-glow)" }}
                >
                  {s.host_name.charAt(0).toUpperCase()}
                </span>
              )}
              {s.is_host ? <Crown className="h-2.5 w-2.5 text-gold" /> : null}
              Hosted by <span className="text-pearl/80">{s.host_name}</span>
            </p>
          )}
          {s.ai_pick && s.ai_reason && (
            <p
              className="mt-1 flex items-start gap-1.5 rounded-lg px-2 py-1 text-[10px] leading-snug"
              style={{
                background: "color-mix(in oklab, var(--gold) 8%, transparent)",
                color: "var(--gold)",
              }}
            >
              <Wand2 className="mt-0.5 h-2.5 w-2.5 shrink-0" />
              <span className="font-medium normal-case tracking-normal">{s.ai_reason}</span>
            </p>
          )}
        </div>

        {/* Photo-1 chip strip: fee, status, skill, gender, tags */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1">
          {fee === "Free" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              Free
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
              {fee}
            </span>
          )}
          {/* Status chip — show ONLY for the high-signal "Live" state. Full /
              Almost-full are already conveyed by the capacity bar + slots-left
              label below, so a third surface for them was visual noise. */}
          {isLive && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em]"
              style={{ background: "var(--card-soft)", color: "var(--card-glow)" }}
            >
              <span className="relative inline-flex h-1.5 w-1.5">
                <span className="absolute inset-0 rounded-full" style={{ background: "var(--card-glow)" }} />
                <span className="absolute inset-0 animate-ping rounded-full" style={{ background: "var(--card-glow)" }} />
              </span>
              Live
            </span>
          )}
          {s.include_host === true && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em]"
              style={{
                background: "color-mix(in oklab, var(--card-core) 14%, transparent)",
                color: "var(--card-glow)",
                boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 28%, transparent)",
              }}
              aria-label="Host is playing in this session"
            >
              <Crown className="h-2.5 w-2.5" aria-hidden="true" /> Host playing
            </span>
          )}
          {s.photographer === true && <PhotographerChip />}

          <HintWrap hint="Anyone can join this open session.">
            <AccessChip access={(s as any).access} size="xs" />
          </HintWrap>
          {s.visibility === "unlisted" && (
            <HintBadge hint="Unlisted — only people with the link can find this session.">
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">
                <Link2 className="h-2.5 w-2.5" /> Unlisted
              </span>
            </HintBadge>
          )}
          {s.visibility === "club" && (
            <HintBadge hint="Club only — you must be a member of the host's club to join.">
              <span
                className="inline-flex items-center gap-1 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-glow"
                aria-label="Club only session"
              >
                <Shield className="h-2.5 w-2.5" /> Club only
              </span>
            </HintBadge>
          )}
          {s.visibility === "private" && (
            <HintBadge hint="Invite only — the host approves each request before you can join.">
              <span
                className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-300"
                aria-label="Invite only session"
              >
                <Lock className="h-2.5 w-2.5" /> Invite only
              </span>
            </HintBadge>
          )}
          {s.recurrence_rule && (
            <HintBadge hint="Recurring weekly — same time, same place each week.">
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
                <Repeat className="h-2.5 w-2.5" /> Weekly
              </span>
            </HintBadge>
          )}
          {chipList.map((c) => (
            <HintBadge key={c.label} hint={c.hint}>
              <span
                title={c.hint}
                data-testid={c.label && /^(\d+v\d+)$/i.test(c.label) ? "card-play-format" : undefined}
                className={cn(
                  "inline-flex max-w-[160px] items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em]",
                  c.tone === "skill" && "bg-gold/12 text-gold",
                  c.tone === "gender" && "bg-[var(--card-soft)] text-[color:var(--card-glow)]",
                  c.tone === "template" && "border border-border bg-[var(--surface-glass)] text-pearl/85",
                  c.tone === "host" && "bg-[var(--card-soft)] text-[color:var(--card-glow)]",
                  (!c.tone || c.tone === "muted") && "border border-border bg-[var(--surface-glass)] text-mist",
                )}
              >
                {c.tone === "skill" && <Flame className="h-2.5 w-2.5 shrink-0" />}
                {c.tone === "host" && <Crown className="h-2.5 w-2.5 shrink-0" />}
                <span className="truncate">{c.label}</span>
              </span>
            </HintBadge>
          ))}
        </div>

        {/* Prayer-break banner (photo 2) */}
        {s.prayer_break && (
          <div
            className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px]"
            style={{
              background: "color-mix(in oklab, var(--gold) 10%, transparent)",
              borderColor: "color-mix(in oklab, var(--gold) 35%, transparent)",
              color: "var(--gold)",
            }}
          >
            <Moon className="h-3.5 w-3.5 shrink-0" />
            <span className="font-semibold">10-min prayer break planned during this session</span>
          </div>
        )}

        {/* Capacity progress + slots-left label */}
        <div className="mt-2.5">
          <div className="mb-1 flex items-center justify-between gap-3 text-[11px]">
            {capLoading && liveCount === null ? (
              <span className="inline-flex items-center gap-1.5 text-mist">
                <Users className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
                <span className="inline-block h-3 w-10 animate-pulse rounded bg-muted" />
                <span className="text-mist/70">/ {hasCapacity ? total : "—"} joined</span>
              </span>
            ) : capError && liveCount === null ? (
              <span className="inline-flex items-center gap-1.5 text-rose-300" data-testid="capacity-error">
                <AlertCircle className="h-3 w-3" />
                <span className="font-semibold">Couldn't load</span>
                {retrySecondsLeft > 0 && (
                  <span className="text-[10px] text-rose-200/80">retrying in {retrySecondsLeft}s</span>
                )}
                <button
                  type="button"
                  onClick={handleRefreshCapacity}
                  className="ml-1 rounded-full border border-rose-300/40 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-rose-200 hover:bg-rose-300/10"
                  title="Reconnect live updates and re-fetch the joined count"
                >
                  Retry now
                </button>
              </span>
            ) : (
              <motion.span
                key={`pl-${taken}-${total}`}
                initial={{ opacity: 0.6 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.35 }}
                className="inline-flex items-center gap-1.5 text-mist"
              >
                <Users className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
                <span className="font-semibold text-pearl">{taken}</span>
                <span className="text-mist/70">
                  / {hasCapacity ? total : "∞"} joined
                  {oversold && <span className="ml-1 text-gold">(+{rawTaken - total})</span>}
                </span>
                <button
                  type="button"
                  onClick={handleRefreshCapacity}
                  aria-label="Refresh capacity"
                  title={
                    subStatus === "live"
                      ? "Live · tap to refresh"
                      : subStatus === "error"
                        ? "Reconnect live updates"
                        : "Refresh"
                  }
                  className="ml-1 grid h-5 w-5 place-items-center rounded-full text-mist/60 hover:bg-muted hover:text-pearl"
                >
                  <RefreshCw className={cn("h-2.5 w-2.5", subStatus === "joining" && "animate-spin")} />
                </button>
                {subStatus === "live" && (
                  <span
                    aria-label="Live"
                    title="Live updates active"
                    className="relative ml-0.5 inline-block h-1.5 w-1.5"
                  >
                    <span className="absolute inset-0 rounded-full bg-emerald-400" />
                    <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
                  </span>
                )}
                {subStatus === "error" && (
                  <span
                    aria-label={retrySecondsLeft > 0 ? `Live updates offline · retrying in ${retrySecondsLeft}s` : "Live updates offline · tap refresh"}
                    title={retrySecondsLeft > 0 ? `Reconnecting in ${retrySecondsLeft}s` : "Live updates offline · tap refresh"}
                    className="ml-0.5 inline-flex items-center gap-1"
                  >
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-400/80" />
                    {retrySecondsLeft > 0 && (
                      <span className="text-[9px] text-rose-300/80">{retrySecondsLeft}s</span>
                    )}
                  </span>
                )}
              </motion.span>
            )}
            <span
              className="text-[10px] font-bold uppercase tracking-[0.2em]"
              style={{ color: full ? "oklch(0.85 0.15 22)" : almostFull ? "var(--gold)" : "var(--card-glow)" }}
            >
              {!hasCapacity
                ? "Open"
                : capLoading && liveCount === null
                  ? "…"
                  : full
                    ? "Waitlist open"
                    : `${remaining} left`}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <motion.div
              className="h-full rounded-full"
              initial={false}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              style={{
                background:
                  full || almostFull
                    ? "var(--gradient-gold)"
                    : "linear-gradient(90deg, var(--card-core), var(--card-glow))",
              }}
            />
          </div>
        </div>

        {/* "You left this session" panel — shown when the viewer cancelled
            their own participant row but the session is still rejoinable. */}
        {!isPast && s._my_part_status === "cancelled" && s.status !== "cancelled" && !full && (
          <div
            role="status"
            aria-label="You left this session"
            className="mt-4 flex w-full flex-col items-center gap-0.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center"
          >
            <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200">
              You left this session
            </span>
            <span className="text-[10px] text-mist">
              Your spot was released. Tap below to rejoin while seats remain.
            </span>
          </div>
        )}

        {/* Primary CTA — full-width, gold, navigates to detail.
            For past/cancelled sessions, render a status panel that explains
            why joining is unavailable and surfaces the end time. */}
        {isPast ? (() => {
          const cancelled = s.status === "cancelled";
          const endIso = s.end_at ?? s.start_at;
          const endLabel = `${fmtDate(endIso)} · ${fmtTime(endIso)} ${formatTimeZone(endIso)}`.trim();
          return (
            <div
              role="status"
              aria-label={cancelled ? "Session cancelled" : "Session ended"}
              className="mt-4 flex w-full flex-col items-center gap-0.5 rounded-2xl border border-zinc-700/40 bg-zinc-800/40 px-4 py-3 text-center"
            >
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-200">
                {cancelled ? "Session cancelled" : "Session ended"}
              </span>
              <span className="text-[10px] text-mist">
                {cancelled
                  ? `Joining and chat are closed. Originally ${endLabel}.`
                  : `Joining and chat are closed. Ended ${endLabel}.`}
              </span>
            </div>
          );
        })() : (
          <motion.button
            type="button"
            onClick={open}
            whileHover={reduce ? undefined : { x: 2 }}
            whileTap={{ scale: 0.97 }}
            transition={transitions.spring}
            aria-label={
              full
                ? `Join waitlist for ${s.title}`
                : isPrivateOrClub
                  ? `Request to join ${s.title}`
                  : `View and join ${s.title}`
            }
            aria-describedby={`cta-hint-${s.id}`}
            className="group/cta relative mt-3 flex w-full items-center justify-between gap-3 overflow-hidden rounded-2xl px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--card-glow)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            style={{
              background:
                "linear-gradient(90deg, color-mix(in oklab, var(--card-core) 12%, transparent) 0%, color-mix(in oklab, var(--card-glow) 6%, transparent) 100%)",
              boxShadow:
                "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 24%, transparent)",
            }}
          >
            <span id={`cta-hint-${s.id}`} className="sr-only">
              Tap or swipe right on the card to open this session.
            </span>
            <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
              <span
                className="absolute -inset-y-2 -left-1/3 w-1/3 -skew-x-12 opacity-0 transition-all duration-700 group-hover/cta:left-[110%] group-hover/cta:opacity-100 motion-reduce:hidden"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, color-mix(in oklab, var(--card-glow) 35%, transparent), transparent)",
                  filter: "blur(8px)",
                }}
              />
            </span>

            <span className="flex min-w-0 flex-col">
              <span
                className="text-[9px] font-bold uppercase tracking-[0.28em]"
                style={{ color: "var(--card-glow)" }}
              >
                {full ? "Waitlist" : isPrivateOrClub ? "Request" : "Join"}
              </span>
              <span className="truncate text-[12px] font-semibold text-pearl/95">
                {full
                  ? "Add me to the waitlist"
                  : isPrivateOrClub
                    ? "Send a join request"
                    : "Tap to view & join"}
              </span>
            </span>

            <motion.span
              aria-hidden
              animate={
                reduce
                  ? undefined
                  : {
                      boxShadow: [
                        `0 0 0 0 color-mix(in oklab, var(--card-glow) ${Math.round(50 * persona.glow)}%, transparent)`,
                        "0 0 0 10px color-mix(in oklab, var(--card-glow) 0%, transparent)",
                      ],
                    }
              }
              transition={{ duration: persona.pulseDur, repeat: Infinity, ease: "easeOut" }}
              className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full"
              style={{
                background: full
                  ? "linear-gradient(135deg, oklch(0.65 0.20 25), oklch(0.78 0.18 22))"
                  : "linear-gradient(135deg, var(--card-core), var(--card-glow))",
                color: full ? "white" : "oklch(0.14 0.02 160)",
              }}
            >
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover/cta:translate-x-0.5 motion-reduce:transition-none" />
            </motion.span>
          </motion.button>
        )}

      </div>
    </motion.div>
  );
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * HintBadge — wraps a badge so it shows an explanatory tooltip on
 * hover (desktop) and on tap (mobile). Uses a controlled Popover so
 * touch users get the same affordance as mouse users.
 */
function HintBadge({ hint, children }: { hint: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const closeT = React.useRef<number | null>(null);
  const clear = () => {
    if (closeT.current) {
      window.clearTimeout(closeT.current);
      closeT.current = null;
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={hint}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            setOpen((v) => !v);
          }}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            clear();
            setOpen(true);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            clear();
            closeT.current = window.setTimeout(() => setOpen(false), 120);
          }}
          className="inline-flex max-w-full items-center bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--card-glow)] focus-visible:ring-offset-2 focus-visible:ring-offset-onyx rounded-full"
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={6}
        className="w-auto max-w-[240px] rounded-xl border border-border bg-onyx/95 px-3 py-2 text-[11px] font-medium normal-case tracking-normal text-pearl shadow-elegant backdrop-blur"
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        {hint}
      </PopoverContent>
    </Popover>
  );
}

/** Same as HintBadge, but for components that already render their own
 *  interactive element (e.g. AccessChip) — uses a span trigger. */
function HintWrap({ hint, children }: { hint: string; children: React.ReactNode }) {
  return <HintBadge hint={hint}>{children as any}</HintBadge>;
}


/**
 * PhotographerChip — flashy 3D-tilting camera badge with a periodic
 * "flash" pulse to telegraph that a photographer will be on-site.
 * Designed to feel premium, satisfying, and attention-grabbing without
 * dominating the chip strip.
 */
/**
 * PhotographerChip config.
 *
 * - `speed`: master tempo in seconds for the breathing + shine cycle.
 *   The text shine, icon tilt, flash and glow all derive from this so the
 *   chip reads as one synchronized beat instead of competing animations.
 * - `intensity`: 0 (subtle) → 1 (flashy). Scales sheen opacity, glow,
 *   tilt amplitude and flash strength together.
 *
 * Defaults are tuned for the Sessions feed; pass overrides where the chip
 * appears in calmer surfaces (e.g. detail page) or hero placements.
 */
export interface PhotographerChipConfig {
  speed?: number;
  intensity?: number;
}

function PhotographerChip({ speed = 3.2, intensity = 0.85 }: PhotographerChipConfig = {}) {
  const reduce = useReducedMotion();
  // Detect Windows High Contrast / forced-colors so we hand off to a
  // system-painted, fully legible chip instead of our gradient text.
  const [forcedColors, setForcedColors] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(forced-colors: active)");
    const sync = () => setForcedColors(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const safeSpeed = Math.max(0.8, speed);
  const safeIntensity = Math.min(1, Math.max(0, intensity));
  // Single shared period keeps shine, breathing, flash & glow in lockstep.
  const period = safeSpeed;
  const flashOpacity = 0.6 + 0.4 * safeIntensity;
  const sheenOpacity = 0.25 + 0.35 * safeIntensity;
  const tiltDeg = 6 + 8 * safeIntensity;
  const scaleAmp = 1 + 0.04 * safeIntensity;
  const staticFallback = reduce || forcedColors;

  return (
    <motion.span
      role="img"
      aria-label="Photographer on-site"
      title="Photographer on-site"
      initial={staticFallback ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
      animate={staticFallback ? { opacity: 1 } : { opacity: 1, scale: 1 }}
      transition={
        staticFallback
          ? { duration: 0.18 }
          : { type: "spring", stiffness: 380, damping: 22 }
      }
      className="relative inline-flex shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-100 max-w-full align-middle forced-colors:bg-[ButtonFace] forced-colors:text-[ButtonText] forced-colors:border forced-colors:border-[ButtonText]"
      style={{
        background: forcedColors
          ? undefined
          : "linear-gradient(135deg, oklch(0.32 0.06 80) 0%, oklch(0.22 0.04 60) 50%, oklch(0.30 0.07 30) 100%)",
        boxShadow: forcedColors
          ? undefined
          : "inset 0 1px 0 oklch(0.96 0.10 90 / 0.35), inset 0 -1px 0 oklch(0 0 0 / 0.5), 0 4px 14px -4px oklch(0.85 0.18 80 / 0.55)",
        transformStyle: "preserve-3d",
        perspective: "400px",
        contain: "paint",
      }}
    >
      {/* Hard camera-flash burst — sharp white pop synced to the beat */}
      {!staticFallback && (
        <>
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0.35, 0] }}
            transition={{ duration: period, repeat: Infinity, ease: "easeOut", times: [0, 0.06, 0.18, 0.5] }}
            style={{
              background:
                "radial-gradient(circle at 22% 50%, oklch(1 0 0 / 1) 0%, oklch(1 0.04 95 / 0.6) 18%, oklch(1 0 0 / 0.15) 40%, transparent 70%)",
              mixBlendMode: "screen",
            }}
          />
          {/* Lens bloom ring expanding from the camera */}
          <motion.span
            aria-hidden
            className="pointer-events-none absolute left-1.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: [0.4, 3.2, 4], opacity: [0, flashOpacity, 0] }}
            transition={{ duration: period, repeat: Infinity, ease: "easeOut", times: [0, 0.18, 0.55] }}
            style={{
              background: "oklch(1 0 0 / 0.9)",
              boxShadow: "0 0 14px 4px oklch(1 0.04 95 / 0.85)",
              mixBlendMode: "screen",
              filter: "blur(0.5px)",
            }}
          />
        </>
      )}
      {/* Specular shine sweep — same period as breathing */}
      {!staticFallback && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          initial={{ x: "-120%" }}
          animate={{ x: "140%" }}
          transition={{ duration: period, repeat: Infinity, ease: "easeInOut" }}
          style={{
            background: `linear-gradient(110deg, transparent 35%, oklch(1 0 0 / ${sheenOpacity}) 50%, transparent 65%)`,
            filter: "blur(2px)",
          }}
        />
      )}
      {/* 3D-tilting camera icon — same period; capped tilt */}
      <motion.span
        aria-hidden
        className="relative grid h-3.5 w-3.5 shrink-0 place-items-center"
        animate={
          staticFallback
            ? undefined
            : {
                rotateY: [-tiltDeg, tiltDeg, -tiltDeg],
                rotateX: [tiltDeg / 3, -tiltDeg / 3, tiltDeg / 3],
                scale: [1, scaleAmp, 1],
              }
        }
        transition={{ duration: period, repeat: Infinity, ease: "easeInOut" }}
        style={{ transformStyle: "preserve-3d" }}
      >
        <Camera
          className="h-3 w-3 text-amber-200 forced-colors:text-[ButtonText]"
          style={{
            filter: staticFallback
              ? "drop-shadow(0 1px 0 oklch(0 0 0 / 0.6))"
              : `drop-shadow(0 0 ${4 + 4 * safeIntensity}px oklch(0.92 0.18 88 / ${0.55 + 0.35 * safeIntensity})) drop-shadow(0 1px 0 oklch(0 0 0 / 0.6))`,
          }}
        />
        {!staticFallback && (
          <motion.span
            aria-hidden
            className="absolute right-[1px] top-[1px] h-1 w-1 rounded-full"
            style={{
              background: "oklch(1 0 0)",
              boxShadow: `0 0 ${4 + 4 * safeIntensity}px 2px oklch(0.95 0.15 88 / ${0.5 + 0.4 * safeIntensity})`,
            }}
            animate={{ opacity: [0.2, 1, 0.2] }}
            transition={{ duration: period / 2, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
      </motion.span>
      {/* "Photo" text — high-contrast amber by default; metallic shine sweep
         shares the master period so it pulses in sync with breathing.
         Falls back to a solid, AA-contrast color under reduced motion or
         forced-colors so the label is always legible. */}
      <span
        className="relative bg-clip-text"
        style={
          staticFallback
            ? { color: forcedColors ? "ButtonText" : "oklch(0.96 0.10 90)" }
            : {
                color: "transparent",
                backgroundImage:
                  "linear-gradient(110deg, oklch(0.92 0.10 88) 0%, oklch(0.92 0.10 88) 35%, oklch(1 0.02 95) 48%, oklch(1 0.05 95) 52%, oklch(0.92 0.10 88) 65%, oklch(0.92 0.10 88) 100%)",
                backgroundSize: "250% 100%",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                animation: `photo-shine ${period}s linear infinite`,
                // Keep a readable amber as fallback color if the gradient
                // ever fails to paint (older WebKit, print, etc.).
                WebkitTextFillColor: "transparent",
              }
        }
      >
        Photo
      </span>
      <style>{`@keyframes photo-shine { 0% { background-position: 200% 0; } 100% { background-position: -50% 0; } }`}</style>
    </motion.span>
  );
}
