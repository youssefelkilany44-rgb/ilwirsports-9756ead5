/**
 * PremiumSessionCard — ILWIR ultra-premium session card.
 *
 * Sport-personalized iconography + micro-animation, realtime joined-count,
 * expandable detail drawer, "Start matching" filter shortcut, and a
 * cinematic Join button (idle → loading → joined → error). One card to
 * rule the Sessions tab list, the home "tonight" carousel, and any future
 * surface (club detail upcoming, etc.).
 */
import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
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
  Loader2,
  Check,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { getSportMeta } from "@/lib/allowed-sports";
import { supabase } from "@/integrations/supabase/client";
import { joinSession } from "@/lib/sessions.functions";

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
  is_host?: boolean | null;
  sports?: { name?: string | null; slug?: string | null } | null;
};

type Tone = "emerald" | "gold" | "sky" | "rose" | "violet" | "amber" | "cyan" | "lime";

// oklch palette for sport-specific accent. Keeps everything in the design
// token vocabulary without polluting the global stylesheet for one-offs.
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

// Per-sport emblem motion. Each sport gets a distinct on-hover/idle animation
// rooted in its real-world physicality so cards feel alive without becoming
// noisy. Falls back to a gentle pulse for unknown sports.
const SPORT_MOTION: Record<string, Variants> = {
  Football:        { idle: { rotate: 0 },        hover: { rotate: 360, transition: { duration: 1.4, ease: "easeInOut" } } },
  Futsal:          { idle: { rotate: 0 },        hover: { rotate: -360, transition: { duration: 1.2, ease: "easeInOut" } } },
  Basketball:      { idle: { y: 0 },             hover: { y: [0, -6, 0, -3, 0], transition: { duration: 0.9, ease: "easeOut" } } },
  Volleyball:      { idle: { y: 0 },             hover: { y: [0, -8, 0], transition: { duration: 0.7 } } },
  Badminton:       { idle: { rotate: 0 },        hover: { rotate: [0, -18, 18, -10, 0], transition: { duration: 0.9 } } },
  Tennis:          { idle: { x: 0 },             hover: { x: [0, -4, 4, -2, 0], transition: { duration: 0.7 } } },
  Padel:           { idle: { x: 0 },             hover: { x: [0, 4, -4, 2, 0], transition: { duration: 0.7 } } },
  Pickleball:      { idle: { rotate: 0 },        hover: { rotate: [0, 12, -8, 4, 0], transition: { duration: 0.7 } } },
  Netball:         { idle: { scale: 1 },         hover: { scale: [1, 1.18, 0.96, 1.08, 1], transition: { duration: 0.7 } } },
  Cricket:         { idle: { rotate: 0 },        hover: { rotate: [0, -25, 0], transition: { duration: 0.6 } } },
  Rugby:           { idle: { rotate: 0 },        hover: { rotate: [0, 25, -10, 0], transition: { duration: 0.7 } } },
  "Sepak Takraw":  { idle: { rotate: 0 },        hover: { rotate: 360, transition: { duration: 1.6, ease: "easeInOut" } } },
  "Table Tennis":  { idle: { x: 0 },             hover: { x: [0, -6, 6, -3, 3, 0], transition: { duration: 0.6 } } },
  Running:         { idle: { x: 0 },             hover: { x: [0, 4, 0], transition: { duration: 0.5, repeat: 1 } } },
  Cycling:         { idle: { rotate: 0 },        hover: { rotate: 360, transition: { duration: 1.0, ease: "linear" } } },
  Swimming:        { idle: { y: 0 },             hover: { y: [0, -3, 3, -2, 0], transition: { duration: 0.9 } } },
  Hiking:          { idle: { rotate: 0 },        hover: { rotate: [0, -10, 10, 0], transition: { duration: 0.8 } } },
  "Gym/Fitness":   { idle: { scale: 1 },         hover: { scale: [1, 1.18, 1], transition: { duration: 0.5, repeat: 1 } } },
  Esports:         { idle: { rotate: 0 },        hover: { rotate: [0, -8, 8, -4, 0], transition: { duration: 0.6 } } },
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function relativeStart(iso: string) {
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (diffMin <= 0) return "Live";
  if (diffMin < 60) return `in ${diffMin}m`;
  if (diffMin < 24 * 60) return `in ${Math.round(diffMin / 60)}h`;
  return `in ${Math.round(diffMin / (24 * 60))}d`;
}

type JoinState = "idle" | "loading" | "joined" | "waitlist" | "error";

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

  // --- Realtime joined count -------------------------------------------------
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

  const taken = Math.max(0, liveCount);
  const total = Math.max(1, s.capacity ?? 0);
  const pct = Math.min(100, (taken / total) * 100);
  const remaining = Math.max(0, total - taken);
  const full = remaining === 0;
  const startMs = new Date(s.start_at).getTime();
  const isLive = startMs - Date.now() <= 90 * 60 * 1000 && startMs - Date.now() > -3600 * 1000;
  const fee = (s.fee_cents ?? 0) > 0
    ? `${s.currency ?? "MYR"} ${((s.fee_cents ?? 0) / 100).toFixed(0)}`
    : "Free";
  const venue = s.venue_name ?? s.venue_address?.split(",")[0] ?? "TBD";

  // --- UI state --------------------------------------------------------------
  const [expanded, setExpanded] = React.useState(false);
  const [joinState, setJoinState] = React.useState<JoinState>("idle");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const join = useServerFn(joinSession);

  const open = () => {
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: s.id } });
  };

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };

  const handleJoin = async (e: React.SyntheticEvent) => {
    stop(e);
    if (joinState === "loading" || joinState === "joined" || joinState === "waitlist") return;
    setJoinState("loading");
    setErrorMsg(null);
    try {
      const res: any = await join({ data: { id: s.id } });
      const status = res?.status ?? (full ? "waitlist" : "joined");
      setJoinState(status === "waitlist" ? "waitlist" : "joined");
      setLiveCount((c) => Math.min(total, c + 1));
    } catch (err: any) {
      setErrorMsg(err?.message ?? "Couldn't join — tap to retry");
      setJoinState("error");
      // Keep error visible so the user can deliberately tap to retry.
    }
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

  const styleVars = {
    "--card-core": palette.core,
    "--card-glow": palette.glow,
    "--card-soft": palette.soft,
    "--card-ink": palette.ink,
  } as React.CSSProperties;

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
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
      className={cn(
        "group relative block cursor-pointer overflow-hidden rounded-[var(--radius-card)] border bg-card shadow-depth-1 outline-none transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:shadow-depth-2 focus-visible:ring-2 focus-visible:ring-[color:var(--card-glow)]",
        variant === "carousel" && "min-w-[280px] snap-start",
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
        {/* Header */}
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
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em]"
                style={{ background: "var(--card-soft)", color: "var(--card-glow)" }}
              >
                {s.sports?.name ?? "Sport"}
              </span>
              {fee === "Free" ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
                  Free
                </span>
              ) : (
                <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
                  {fee}
                </span>
              )}
              {s.visibility === "private" && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
                  <Lock className="h-2.5 w-2.5" /> Private
                </span>
              )}
              {s.visibility === "club" && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
                  <Shield className="h-2.5 w-2.5" /> Club
                </span>
              )}
              {s.recurrence_rule && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
                  <Repeat className="h-2.5 w-2.5" /> Weekly
                </span>
              )}
              {s.prayer_break && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em]"
                  style={{ background: "color-mix(in oklab, var(--gold) 14%, transparent)", color: "var(--gold)" }}
                >
                  <Moon className="h-2.5 w-2.5" /> Prayer break
                </span>
              )}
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
            </div>

            <h3 className="mt-2 font-display text-[15px] font-bold leading-tight text-pearl line-clamp-2">
              {s.title}
            </h3>
            {s.host_name && (
              <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                {s.is_host ? <Crown className="h-2.5 w-2.5 text-gold" /> : null}
                Hosted by <span className="text-pearl/80">{s.host_name}</span>
              </p>
            )}
          </div>
        </div>

        {/* Info grid */}
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-mist">
          <span className="inline-flex items-center gap-1.5 truncate">
            <MapPin className="h-3 w-3 shrink-0" style={{ color: "var(--card-glow)" }} />
            <span className="truncate">{venue}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
            {fmtTime(s.start_at)}
          </span>
          <motion.span
            key={`count-${taken}`}
            initial={{ scale: 1 }}
            animate={{ scale: [1, 1.06, 1] }}
            transition={{ duration: 0.45 }}
            className="inline-flex items-center gap-1.5"
          >
            <Users className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
            {taken}/{total} {full ? "· full" : `· ${remaining} left`}
          </motion.span>
          {s.distance_km != null ? (
            <span className="inline-flex items-center gap-1.5 justify-self-end text-[10px] uppercase tracking-[0.2em]" style={{ color: "var(--card-glow)" }}>
              {s.distance_km.toFixed(1)} km
            </span>
          ) : s.min_skill ? (
            <span className="inline-flex items-center gap-1.5 justify-self-end text-[10px] uppercase tracking-[0.2em] text-gold">
              <Flame className="h-3 w-3" /> {s.min_skill}
            </span>
          ) : (
            <span />
          )}
        </div>

        {/* Capacity bar */}
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="h-full rounded-full"
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            style={{
              background: full
                ? "var(--gradient-gold)"
                : "linear-gradient(90deg, var(--card-core), var(--card-glow))",
            }}
          />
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
                  <p className="text-pearl/80 leading-relaxed line-clamp-4">{s.description}</p>
                )}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {s.min_skill && (
                    <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-gold">
                      <Flame className="h-3 w-3" /> {s.min_skill}
                    </span>
                  )}
                  {s.gender && s.gender !== "any" && (
                    <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em]">
                      <Shield className="h-3 w-3" /> {s.gender}
                    </span>
                  )}
                  {s.recurrence_rule && (
                    <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em]">
                      <Repeat className="h-3 w-3" /> Weekly
                    </span>
                  )}
                  {s.prayer_break && (
                    <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-gold">
                      <Moon className="h-3 w-3" /> Prayer break
                    </span>
                  )}
                </div>
                {s.tags && s.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {s.tags.map((t) => (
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

        {/* Action row */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
              {relativeStart(s.start_at)}
            </span>
            <button
              type="button"
              onClick={(e) => { stop(e); setExpanded((v) => !v); }}
              aria-expanded={expanded}
              aria-label={expanded ? "Hide details" : "Show details"}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-[var(--surface-glass)] text-mist transition-colors hover:text-pearl"
            >
              <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
                <ChevronDown className="h-3 w-3" />
              </motion.span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleMatch}
              aria-label="Start matching with these filters"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-[var(--surface-glass)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-pearl backdrop-blur transition-colors hover:[border-color:color-mix(in_oklab,var(--card-glow)_55%,transparent)]"
            >
              <Sparkles className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
              Start matching
            </button>

            <div className="flex flex-col items-end gap-0.5">
              <JoinPill
                joinState={joinState}
                full={full}
                errorMsg={errorMsg}
                onClick={handleJoin}
              />
              <AnimatePresence>
                {joinState === "error" && errorMsg && (
                  <motion.span
                    key="err-cap"
                    initial={{ opacity: 0, y: -2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="text-[9px] uppercase tracking-[0.18em] text-rose-400"
                  >
                    {errorMsg}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function JoinPill({
  joinState,
  full,
  errorMsg,
  onClick,
}: {
  joinState: JoinState;
  full: boolean;
  errorMsg: string | null;
  onClick: (e: React.SyntheticEvent) => void;
}) {
  const baseStyle = {
    background: full
      ? "var(--gradient-gold)"
      : "linear-gradient(135deg, var(--card-core), var(--card-glow))",
    color: "var(--card-ink)",
    boxShadow: "0 8px 24px -12px var(--card-core)",
  } as React.CSSProperties;

  const success = joinState === "joined" || joinState === "waitlist";

  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={joinState === "loading" || success}
      whileTap={{ scale: 0.94 }}
      transition={transitions.spring}
      className="relative inline-flex h-7 min-w-[112px] items-center justify-center gap-1 overflow-hidden rounded-full px-3 text-[10px] font-bold uppercase tracking-[0.22em] transition-transform"
      style={
        joinState === "error"
          ? {
              background: "color-mix(in oklab, oklch(0.65 0.20 25) 80%, transparent)",
              color: "white",
              boxShadow: "0 8px 24px -12px oklch(0.65 0.20 25)",
            }
          : success
            ? {
                background: "linear-gradient(135deg, oklch(0.68 0.16 158), oklch(0.82 0.17 156))",
                color: "oklch(0.18 0.02 156)",
                boxShadow: "0 10px 28px -10px oklch(0.68 0.16 158)",
              }
            : baseStyle
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        {joinState === "loading" ? (
          <motion.span
            key="loading"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="inline-flex items-center gap-1"
          >
            <Loader2 className="h-3 w-3 animate-spin" />
            Joining
          </motion.span>
        ) : joinState === "joined" ? (
          <motion.span
            key="joined"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={transitions.spring}
            className="inline-flex items-center gap-1"
          >
            <Check className="h-3 w-3" />
            You're in
          </motion.span>
        ) : joinState === "waitlist" ? (
          <motion.span
            key="waitlist"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={transitions.spring}
            className="inline-flex items-center gap-1"
          >
            <Check className="h-3 w-3" />
            Waitlisted
          </motion.span>
        ) : joinState === "error" ? (
          <motion.span
            key="error"
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: [0, -3, 3, -2, 2, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="inline-flex items-center gap-1"
            title={errorMsg ?? "Try again"}
          >
            <AlertCircle className="h-3 w-3" />
            Retry
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="inline-flex items-center gap-1"
          >
            {full ? "Join waitlist" : "Quick join"}
            <span aria-hidden>→</span>
          </motion.span>
        )}
      </AnimatePresence>

      {/* Success bloom */}
      <AnimatePresence>
        {success && (
          <motion.span
            key="bloom"
            aria-hidden
            initial={{ scale: 0, opacity: 0.7 }}
            animate={{ scale: 4, opacity: 0 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ background: "radial-gradient(circle, var(--card-glow) 0%, transparent 60%)" }}
          />
        )}
      </AnimatePresence>
    </motion.button>
  );
}
