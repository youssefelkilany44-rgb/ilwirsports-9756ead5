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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { getSportMeta } from "@/lib/allowed-sports";
import { supabase } from "@/integrations/supabase/client";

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
  visibility?: "public" | "private" | "club" | null;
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
  sports?: { name?: string | null; slug?: string | null } | null;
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

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function relativeStart(iso: string) {
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (diffMin <= 0) return "Live";
  if (diffMin < 60) return `in ${diffMin}m`;
  if (diffMin < 24 * 60) return `in ${Math.round(diffMin / 60)}h`;
  return `in ${Math.round(diffMin / (24 * 60))}d`;
}

export function PremiumSessionCard({
  s,
  highlighted = false,
  variant = "list",
  innerRef,
}: {
  s: PremiumSession;
  highlighted?: boolean;
  variant?: "list" | "carousel";
  innerRef?: React.Ref<HTMLDivElement>;
}) {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const meta = getSportMeta(s.sports?.name ?? null);
  const tone = (meta?.tone ?? "emerald") as Tone;
  const palette = TONE[tone];
  const emoji = meta?.emoji ?? "🏆";
  const sportName = s.sports?.name ?? "";
  const sportVariants = SPORT_MOTION[sportName];

  // Realtime joined count -----------------------------------------------------
  const [liveCount, setLiveCount] = React.useState<number>(s.joined_count ?? 0);
  React.useEffect(() => {
    setLiveCount(s.joined_count ?? 0);
  }, [s.joined_count]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const ch = supabase
      .channel(`sp:${s.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "session_participants", filter: `session_id=eq.${s.id}` },
        async () => {
          const { count } = await supabase
            .from("session_participants")
            .select("id", { count: "exact", head: true })
            .eq("session_id", s.id)
            .eq("status", "joined");
          if (typeof count === "number") setLiveCount(count);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [s.id]);

  // Derived numbers -----------------------------------------------------------
  const taken = Math.max(0, liveCount);
  const total = Math.max(1, s.capacity ?? 0);
  const remaining = Math.max(0, total - taken);
  const pct = Math.min(100, (taken / total) * 100);
  const full = remaining === 0;
  const almostFull = !full && pct >= 70;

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
  const venueArea =
    s.venue_name && s.venue_address
      ? s.venue_address.split(",").slice(1).join(",").trim() || s.venue_address.split(",")[0]?.trim() || null
      : null;

  // Slots-left pill tone shifts as the session fills.
  const slotsTone = full
    ? { bg: "color-mix(in oklab, oklch(0.65 0.20 25) 22%, transparent)", fg: "oklch(0.85 0.15 22)" }
    : almostFull
      ? { bg: "color-mix(in oklab, var(--gold) 18%, transparent)", fg: "var(--gold)" }
      : { bg: "var(--card-soft)", fg: "var(--card-glow)" };

  const statusLabel = full ? "Full" : almostFull ? "Almost full" : isLive ? "Live" : "Open";
  const ctaLabel = full
    ? "Join Waitlist"
    : s.visibility === "private" || s.visibility === "club"
      ? "Request to Join"
      : "+ Join Session";

  // UI state ------------------------------------------------------------------
  const [expanded, setExpanded] = React.useState(false);

  const open = () => {
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: s.id } });
  };
  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  const handleMatch = (e: React.SyntheticEvent) => {
    stop(e);
    void navigate({
      to: "/sessions",
      search: {
        sport: s.sports?.slug ?? undefined,
        skill: s.min_skill ?? undefined,
        gender: s.gender && s.gender !== "any" ? s.gender : undefined,
        tag: s.tags && s.tags.length > 0 ? s.tags.join(" ") : undefined,
      } as any,
    });
  };
  const handleJoinNav = (e: React.SyntheticEvent) => {
    stop(e);
    open();
  };

  const styleVars = {
    "--card-core": palette.core,
    "--card-glow": palette.glow,
    "--card-soft": palette.soft,
    "--card-ink": palette.ink,
  } as React.CSSProperties;

  // Tag chips list (skill, gender, then up to 2 free tags).
  const chipList: Array<{ label: string; tone?: "muted" | "skill" | "gender" }> = [];
  if (s.min_skill) chipList.push({ label: cap(s.min_skill), tone: "skill" });
  if (s.gender === "male") chipList.push({ label: "Men Only", tone: "gender" });
  if (s.gender === "female") chipList.push({ label: "Women Only", tone: "gender" });
  for (const t of (s.tags ?? []).slice(0, 2)) chipList.push({ label: t, tone: "muted" });

  return (
    <motion.div
      ref={innerRef as any}
      whileHover="hover"
      initial="idle"
      animate="idle"
      whileTap={tap}
      transition={transitions.spring}
      style={styleVars}
      role="button"
      tabIndex={0}
      aria-label={`Open session ${s.title}`}
      data-testid="premium-session-card"
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
      className={cn(
        "group relative block cursor-pointer overflow-hidden rounded-[var(--radius-card)] border bg-card shadow-depth-1 outline-none transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:shadow-depth-2 focus-visible:ring-2 focus-visible:ring-[color:var(--card-glow)]",
        variant === "carousel" && "min-w-[300px] snap-start",
        highlighted
          ? "ring-2 ring-[color:var(--card-glow)] [border-color:color-mix(in_oklab,var(--card-glow)_55%,transparent)]"
          : "border-border hover:[border-color:color-mix(in_oklab,var(--card-core)_45%,transparent)]",
      )}
    >
      {/* Stadium ambience */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70"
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

      <div className="relative p-4">
        {/* Header row: medallion + title block + slots pill */}
        <div className="flex items-start gap-3">
          <motion.div
            variants={reduce ? undefined : sportVariants}
            className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-xl will-change-transform"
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
              <motion.span
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={transitions.spring}
                aria-label={`Energy: ${eMeta.label}`}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em]"
                style={{ background: eMeta.bg, color: eMeta.fg }}
              >
                <Zap className="h-2.5 w-2.5" />
                {eMeta.label}
                {eMeta.pulse && (
                  <span className="relative inline-flex h-1.5 w-1.5">
                    <span className="absolute inset-0 rounded-full" style={{ background: eMeta.fg }} />
                    <span className="absolute inset-0 animate-ping rounded-full" style={{ background: eMeta.fg }} />
                  </span>
                )}
              </motion.span>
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
              aria-label={full ? "Session full" : `${remaining} slots left`}
            >
              {full ? "Full" : `${remaining} left`}
            </motion.span>
          </div>
        </div>

        {/* Sport · Venue · Host row */}
        <div className="mt-3 space-y-1 text-[11px] text-mist">
          <p className="inline-flex items-center gap-2">
            <span className="font-semibold text-pearl/80">{s.sports?.name ?? "Sport"}</span>
            <span className="text-mist/60">·</span>
            <span className="inline-flex items-center gap-1 truncate" aria-label={`Location ${venueName}${venueArea ? `, ${venueArea}` : ""}`}>
              <MapPin className="h-3 w-3 shrink-0" style={{ color: "var(--card-glow)" }} />
              <span className="truncate font-medium text-pearl/90">{venueName}</span>
              {venueArea && <span className="truncate text-mist/70">· {venueArea}</span>}
            </span>
            {s.distance_km != null && (
              <>
                <span className="text-mist/60">·</span>
                <span className="inline-flex items-center gap-0.5 text-[10px] uppercase tracking-[0.18em]" style={{ color: "var(--card-glow)" }}>
                  {s.distance_km.toFixed(1)} km
                  <ChevronRight className="h-3 w-3" />
                </span>
              </>
            )}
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
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {fee === "Free" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              Free
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
              {fee}
            </span>
          )}
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em]"
            style={{
              background: full
                ? "color-mix(in oklab, oklch(0.65 0.20 25) 18%, transparent)"
                : isLive
                  ? "var(--card-soft)"
                  : "color-mix(in oklab, var(--card-core) 14%, transparent)",
              color: full ? "oklch(0.85 0.15 22)" : "var(--card-glow)",
            }}
          >
            {isLive && (
              <span className="relative inline-flex h-1.5 w-1.5">
                <span className="absolute inset-0 rounded-full" style={{ background: "var(--card-glow)" }} />
                <span className="absolute inset-0 animate-ping rounded-full" style={{ background: "var(--card-glow)" }} />
              </span>
            )}
            {statusLabel}
          </span>
          {s.visibility === "private" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              <Lock className="h-2.5 w-2.5" /> Private
            </span>
          )}
          {s.visibility === "club" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              <Shield className="h-2.5 w-2.5" /> Club
            </span>
          )}
          {s.recurrence_rule && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              <Repeat className="h-2.5 w-2.5" /> Weekly
            </span>
          )}
          {chipList.map((c) => (
            <span
              key={c.label}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em]",
                c.tone === "skill" && "bg-gold/12 text-gold",
                c.tone === "gender" && "bg-[var(--card-soft)] text-[color:var(--card-glow)]",
                (!c.tone || c.tone === "muted") && "border border-border bg-[var(--surface-glass)] text-mist",
              )}
            >
              {c.tone === "skill" && <Flame className="h-2.5 w-2.5" />}
              {c.label}
            </span>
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

        {/* Capacity progress + slots-left label (photo 2) */}
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 text-mist">
              <Users className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
              <motion.span key={`pl-${taken}`} initial={{ scale: 1 }} animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 0.45 }}>
                {taken}/{total} Players
              </motion.span>
            </span>
            <span
              className="text-[10px] font-bold uppercase tracking-[0.2em]"
              style={{ color: full ? "oklch(0.85 0.15 22)" : almostFull ? "var(--gold)" : "var(--card-glow)" }}
            >
              {full ? "Full — join waitlist" : `${remaining} ${remaining === 1 ? "Slot" : "Slots"} Left`}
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

        {/* Expandable detail drawer */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="expanded"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
              onClick={stop}
              onKeyDown={stop}
            >
              <div className="mt-3 space-y-2 border-t border-border pt-3 text-[11px] text-mist">
                {s.description && (
                  <p className="leading-relaxed text-pearl/80 line-clamp-4">{s.description}</p>
                )}
                {s.tags && s.tags.length > 2 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {s.tags.slice(2).map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-border bg-[var(--surface-glass)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-mist"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary CTA — full-width, gold, navigates to detail */}
        <motion.button
          type="button"
          onClick={handleJoinNav}
          whileTap={{ scale: 0.97 }}
          transition={transitions.spring}
          className="mt-4 inline-flex h-11 w-full items-center justify-center gap-1.5 overflow-hidden rounded-full text-[12px] font-bold uppercase tracking-[0.22em]"
          style={{
            background: full
              ? "linear-gradient(135deg, oklch(0.65 0.20 25), oklch(0.78 0.18 22))"
              : "var(--gradient-gold)",
            color: full ? "white" : "oklch(0.18 0.02 80)",
            boxShadow: full
              ? "0 12px 32px -12px oklch(0.65 0.20 25 / 0.6)"
              : "0 12px 32px -12px color-mix(in oklab, var(--gold) 60%, transparent)",
          }}
          aria-label={ctaLabel}
        >
          {ctaLabel}
        </motion.button>

        {/* Footer micro-actions: Start matching + expand */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleMatch}
            aria-label="Start matching with these filters"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-[var(--surface-glass)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-pearl backdrop-blur transition-colors hover:[border-color:color-mix(in_oklab,var(--card-glow)_55%,transparent)]"
          >
            <Sparkles className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
            Start matching
          </button>
          <button
            type="button"
            onClick={(e) => { stop(e); setExpanded((v) => !v); }}
            aria-expanded={expanded}
            aria-label={expanded ? "Hide details" : "Show details"}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-[var(--surface-glass)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist transition-colors hover:text-pearl"
          >
            {expanded ? "Hide" : "Details"}
            <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
              <ChevronDown className="h-3 w-3" />
            </motion.span>
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
