/**
 * ReputationRadarHero — premium FIFA-card-style reputation surface.
 *
 * Big hexagon radar with:
 *  - numeric value rendered at each axis (e.g. "ATT 82")
 *  - prominent OVR headline (weighted average, gold)
 *  - per-stat pills (full label) with strong/dev color coding
 *  - tap any stat → in-place explainer (meaning + how to raise)
 *  - animated polygon draw + value count-up on reveal
 *    (reduced-motion → static instant render, motion policy compliant)
 *
 * Presentation-only. Reuses existing radar data shapes — pass either the
 * full StatBlock[] from getAthleteStats or the public RadarStat[] from
 * getPublicReputation. The stat-meta helper enriches missing copy.
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { motion, useInView, useReducedMotion, useMotionValue, animate, useTransform } from "framer-motion";
import { X } from "lucide-react";
import {
  enrichStats,
  computeOVR,
  ovrTier,
  statTone,
  type RatedStat,
  type StatKey,
} from "@/lib/stat-meta";
import { cn } from "@/lib/utils";

type InputStat = { key: StatKey | string; value: number; label?: string; tip?: string; how?: string };

type Props = {
  stats: InputStat[];
  /** Optional sub-heading e.g. "Reputation Engine" — defaults to none. */
  title?: string;
  /** Optional sub-line e.g. "Updated weekly". */
  subtitle?: string;
  className?: string;
};

const TONE_TEXT: Record<"gold" | "emerald" | "mist", string> = {
  gold: "text-gold",
  emerald: "text-emerald-glow",
  mist: "text-mist",
};
const TONE_BORDER: Record<"gold" | "emerald" | "mist", string> = {
  gold: "border-gold/45 bg-gold/[0.06]",
  emerald: "border-emerald-core/40 bg-emerald-core/[0.06]",
  mist: "border-border bg-card/40",
};

function ReputationRadarHeroInner({ stats: input, title, subtitle, className }: Props) {
  const reduced = useReducedMotion();
  const stats = useMemo(() => enrichStats(input), [input]);
  const ovr = useMemo(() => computeOVR(stats), [stats]);
  const tier = ovrTier(ovr);
  const [active, setActive] = useState<RatedStat | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const inView = useInView(wrapRef, { once: true, amount: 0.35 });
  const shouldAnimate = !reduced && inView;

  return (
    <div
      ref={wrapRef}
      className={cn(
        "relative isolate overflow-hidden rounded-3xl border border-gold/25 p-4 sm:p-6",
        className,
      )}
      style={{
        background:
          "radial-gradient(120% 70% at 50% 0%, oklch(0.78 0.17 156 / 0.10), transparent 60%)," +
          "linear-gradient(160deg, oklch(0.13 0.02 160 / 0.92) 0%, oklch(0.08 0.005 160 / 0.92) 100%)",
      }}
    >
      {/* Header strip */}
      {(title || subtitle) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
            {title ?? "Reputation"}
          </p>
          {subtitle && (
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-mist">{subtitle}</p>
          )}
        </div>
      )}

      <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        {/* Radar — scales with container, max 360 */}
        <div className="relative mx-auto w-full max-w-[360px]">
          <BigRadar stats={stats} animate={shouldAnimate} />
        </div>

        {/* OVR + tier badge */}
        <div className="flex flex-col items-center sm:items-end">
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-mist">OVR</p>
          <CountUp
            value={ovr}
            animate={shouldAnimate}
            className="font-display text-[68px] font-black leading-none text-gold sm:text-[88px]"
            style={{ textShadow: "0 0 28px oklch(0.78 0.17 156 / 0.45)" }}
          />
          <span
            className={cn(
              "mt-2 rounded-full border px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.22em]",
              TONE_BORDER[tier.tone],
              TONE_TEXT[tier.tone],
            )}
          >
            {tier.label}
          </span>
        </div>
      </div>

      {/* Stat pills with FULL labels */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stats.map((s) => {
          const tone = statTone(s.value);
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setActive(s)}
              className={cn(
                "group flex items-center justify-between rounded-xl border px-3 py-2 text-left transition active:scale-[0.97]",
                TONE_BORDER[tone],
              )}
              aria-label={`${s.label} ${s.value}. Tap to learn how it grows.`}
            >
              <div className="min-w-0">
                <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">{s.key}</p>
                <p className="truncate font-display text-[12px] font-bold uppercase tracking-[0.08em] text-pearl">
                  {s.label}
                </p>
              </div>
              <CountUp
                value={s.value}
                animate={shouldAnimate}
                className={cn(
                  "ml-3 shrink-0 font-display text-[22px] font-black leading-none",
                  TONE_TEXT[tone],
                )}
              />
            </button>
          );
        })}
      </div>

      <p className="mt-3 text-center text-[11px] text-mist">
        Tap a stat to see what it means and how to raise it.
      </p>

      <StatExplainer stat={active} onClose={() => setActive(null)} />
    </div>
  );
}

/* ---------------- Radar SVG ---------------- */

function BigRadar({ stats, animate: shouldAnimate }: { stats: RatedStat[]; animate: boolean }) {
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 56;
  const n = stats.length;

  const angle = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const point = (i: number, v: number) => {
    const a = angle(i);
    const rad = (Math.max(0, Math.min(99, v)) / 99) * r;
    return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
  };
  const ringPath = (frac: number) =>
    stats
      .map((_, i) => {
        const a = angle(i);
        const x = cx + Math.cos(a) * r * frac;
        const y = cy + Math.sin(a) * r * frac;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ") + " Z";

  const dataPath =
    stats
      .map((s, i) => {
        const [x, y] = point(i, s.value);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ") + " Z";

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width="100%"
      height="100%"
      className="block overflow-visible"
      role="img"
      aria-label="Reputation radar"
    >
      <defs>
        <radialGradient id="rep-fill" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="oklch(0.78 0.17 156 / 0.65)" />
          <stop offset="65%" stopColor="oklch(0.78 0.14 120 / 0.40)" />
          <stop offset="100%" stopColor="oklch(0.86 0.10 84 / 0.18)" />
        </radialGradient>
        <linearGradient id="rep-stroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="oklch(0.86 0.10 84)" />
          <stop offset="55%" stopColor="oklch(0.78 0.17 156)" />
          <stop offset="100%" stopColor="oklch(0.86 0.10 84)" />
        </linearGradient>
        <filter id="rep-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Concentric rings */}
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <path
          key={f}
          d={ringPath(f)}
          fill="none"
          stroke="oklch(0.78 0.12 82 / 0.18)"
          strokeWidth={1}
        />
      ))}
      {/* Axis spokes */}
      {stats.map((_, i) => {
        const a = angle(i);
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={cx + Math.cos(a) * r}
            y2={cy + Math.sin(a) * r}
            stroke="oklch(0.78 0.12 82 / 0.18)"
            strokeWidth={1}
          />
        );
      })}

      {/* Filled polygon */}
      <motion.path
        d={dataPath}
        fill="url(#rep-fill)"
        stroke="url(#rep-stroke)"
        strokeWidth={2}
        filter="url(#rep-glow)"
        initial={shouldAnimate ? { pathLength: 0, opacity: 0 } : false}
        animate={shouldAnimate ? { pathLength: 1, opacity: 1 } : { pathLength: 1, opacity: 1 }}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
      />

      {/* Vertex dots */}
      {stats.map((s, i) => {
        const [x, y] = point(i, s.value);
        return (
          <circle
            key={`d-${s.key}`}
            cx={x}
            cy={y}
            r={3.5}
            fill="oklch(0.97 0.005 90)"
            stroke="oklch(0.86 0.10 84)"
            strokeWidth={1.2}
          />
        );
      })}

      {/* Axis labels + values */}
      {stats.map((s, i) => {
        const a = angle(i);
        const lx = cx + Math.cos(a) * (r + 28);
        const ly = cy + Math.sin(a) * (r + 28);
        const tone = statTone(s.value);
        const color =
          tone === "gold"
            ? "oklch(0.86 0.14 84)"
            : tone === "emerald"
              ? "oklch(0.82 0.16 156)"
              : "oklch(0.78 0.02 160)";
        return (
          <g key={`l-${s.key}`} textAnchor="middle">
            <text
              x={lx}
              y={ly - 7}
              fill="oklch(0.86 0.10 84)"
              style={{ font: "700 11px ui-monospace, monospace", letterSpacing: "0.2em" }}
            >
              {s.key}
            </text>
            <text
              x={lx}
              y={ly + 11}
              fill={color}
              style={{
                font: "900 18px ui-sans-serif, system-ui",
                filter: "drop-shadow(0 1px 0 oklch(0 0 0 / 0.7))",
              }}
            >
              {s.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ---------------- Count-up ---------------- */

function CountUp({
  value,
  animate: shouldAnimate,
  className,
  style,
}: {
  value: number;
  animate: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const mv = useMotionValue(shouldAnimate ? 0 : value);
  const rounded = useTransform(mv, (v) => Math.round(v));
  const [display, setDisplay] = useState<number>(shouldAnimate ? 0 : value);

  useEffect(() => {
    const unsub = rounded.on("change", (v) => setDisplay(v));
    return () => unsub();
  }, [rounded]);

  useEffect(() => {
    if (!shouldAnimate) {
      mv.set(value);
      setDisplay(value);
      return;
    }
    const controls = animate(mv, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
    });
    return () => controls.stop();
  }, [value, shouldAnimate, mv]);

  return (
    <span className={className} style={style}>
      {display}
    </span>
  );
}

/* ---------------- Stat explainer sheet ---------------- */

function StatExplainer({ stat, onClose }: { stat: RatedStat | null; onClose: () => void }) {
  if (!stat) return null;
  return (
    <>
      <div
        className="fixed inset-0 z-[80] bg-onyx/70 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-label={`${stat.label} explained`}
        className="fixed inset-x-0 bottom-0 z-[81] mx-auto max-w-md rounded-t-3xl border-t border-gold/30 p-6 animate-slide-in-right"
        style={{
          background:
            "linear-gradient(180deg, oklch(0.16 0.02 160) 0%, oklch(0.09 0.01 160) 100%)",
          boxShadow: "0 -20px 60px -20px oklch(0.78 0.17 156 / 0.35)",
        }}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gold/40" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-gold">
              {stat.key} · {stat.label}
            </p>
            <p
              className="mt-1 font-display text-5xl font-black text-pearl"
              style={{ textShadow: "0 0 22px oklch(0.78 0.17 156 / 0.55)" }}
            >
              {stat.value}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border/60 bg-background/50 text-mist hover:text-pearl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-pearl/90">{stat.meaning}</p>
        <div className="mt-4 rounded-xl border border-gold/20 bg-background/40 p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-emerald-glow">
            How to raise it
          </p>
          <p className="mt-1 text-xs text-mist">{stat.how ?? stat.raise}</p>
        </div>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-muted/40">
          <div
            className="h-full transition-[width] duration-700"
            style={{
              width: `${stat.value}%`,
              background: "linear-gradient(90deg, var(--emerald-glow), var(--gold))",
            }}
          />
        </div>
        <div className="h-6" />
      </div>
    </>
  );
}

export const ReputationRadarHero = memo(ReputationRadarHeroInner);
