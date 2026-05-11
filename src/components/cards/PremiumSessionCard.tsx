/**
 * PremiumSessionCard — ILWIR ultra-premium session card.
 *
 * Sport-personalized gradient halo, live status, realtime slot indicator,
 * dense-but-readable info hierarchy, spring tap feedback, and a stadium-glow
 * CTA. Used everywhere a session row is rendered (Sessions tab list, home
 * "tonight" carousel, club detail upcoming, etc.).
 */
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { getSportMeta } from "@/lib/allowed-sports";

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

function fmtTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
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
  const days = Math.round(diffMin / (24 * 60));
  return `in ${days}d`;
}

export function PremiumSessionCard({
  s,
  highlighted = false,
  variant = "list",
  innerRef,
}: {
  s: PremiumSession;
  highlighted?: boolean;
  /** "list" = full-width row, "carousel" = compact horizontal snap card */
  variant?: "list" | "carousel";
  innerRef?: React.Ref<HTMLAnchorElement>;
}) {
  const meta = getSportMeta(s.sports?.name ?? null);
  const tone = (meta?.tone ?? "emerald") as Tone;
  const palette = TONE[tone];
  const emoji = meta?.emoji ?? "🏆";
  const taken = Math.max(0, s.joined_count ?? 0);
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

  const styleVars = {
    "--card-core": palette.core,
    "--card-glow": palette.glow,
    "--card-soft": palette.soft,
    "--card-ink": palette.ink,
  } as React.CSSProperties;

  return (
    <motion.div
      whileTap={tap}
      transition={transitions.spring}
      style={styleVars}
      className={cn("relative", variant === "carousel" && "min-w-[280px] snap-start")}
    >
      <Link
        ref={innerRef as any}
        to="/sessions/$sessionId"
        params={{ sessionId: s.id }}
        className={cn(
          "group relative block overflow-hidden rounded-[var(--radius-card)] border bg-card shadow-depth-1 transition-[box-shadow,border-color,transform] duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:shadow-depth-2",
          highlighted
            ? "ring-2 ring-[color:var(--card-glow)] [border-color:color-mix(in_oklab,var(--card-glow)_55%,transparent)]"
            : "border-border hover:[border-color:color-mix(in_oklab,var(--card-core)_45%,transparent)]",
        )}
      >
        {/* Stadium ambience: soft sport-tone halo + diagonal sweep */}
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
          {/* Header row: sport medallion + meta chips */}
          <div className="flex items-start gap-3">
            <div
              className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-xl"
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
            </div>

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
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3 w-3" style={{ color: "var(--card-glow)" }} />
              {taken}/{total} {full ? "· full" : `· ${remaining} left`}
            </span>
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
            {s.min_skill && s.distance_km != null && (
              <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-gold">
                <Flame className="h-3 w-3" /> {s.min_skill}
              </span>
            )}
            {s.gender && s.gender !== "any" && (
              <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-mist">
                <Shield className="h-3 w-3" /> {s.gender}
              </span>
            )}
          </div>

          {/* Tags */}
          {s.tags && s.tags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1">
              {s.tags.slice(0, 4).map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-border bg-[var(--surface-glass)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-mist"
                >
                  {t}
                </span>
              ))}
            </div>
          )}

          {/* Capacity bar + countdown + CTA */}
          <div className="mt-3 space-y-1.5">
            <div className="h-1 overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  background: full
                    ? "var(--gradient-gold)"
                    : "linear-gradient(90deg, var(--card-core), var(--card-glow))",
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
                {relativeStart(s.start_at)}
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] transition-transform duration-[var(--dur-base)] ease-[var(--ease-spring)] group-hover:scale-[1.03]"
                style={{
                  background: full
                    ? "var(--gradient-gold)"
                    : "linear-gradient(135deg, var(--card-core), var(--card-glow))",
                  color: "var(--card-ink)",
                  boxShadow: "0 8px 24px -12px var(--card-core)",
                }}
              >
                {full ? "Join waitlist" : "Quick join"}
                <span aria-hidden>→</span>
              </span>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
