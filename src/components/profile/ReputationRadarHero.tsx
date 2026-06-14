/**
 * ReputationRadarHero — premium reputation surface.
 *
 * Reuses the proven AthleteRadar SVG render (the same one rendered in the
 * leaderboard expanded preview) so the radar never collapses to a black
 * void. Adds an OVR headline + tier badge + per-stat numeric pills, and
 * keeps the "what is this stat" explainer inline, directly below the radar
 * controls, so profile/card surfaces never stack modal or portal layers.
 *
 * Presentation-only. No animation loops; mount-only count-up + radar draw
 * inherited from AthleteRadar. Reduced-motion respected.
 */
import { memo, useMemo, useState } from "react";
import { AthleteRadar } from "@/components/profile/AthleteRadar";
import { InlineStatExplainer, type InlineStat } from "@/components/profile/InlineStatExplainer";
import {
  enrichStats,
  computeOVR,
  ovrTier,
  statTone,
  type RatedStat,
  type StatKey,
} from "@/lib/stat-meta";
import type { StatBlock } from "@/lib/athlete-stats.functions";
import { cn } from "@/lib/utils";

type InputStat = { key: StatKey | string; value: number; label?: string; tip?: string; how?: string };

type Props = {
  stats: InputStat[];
  title?: string;
  subtitle?: string;
  className?: string;
};

const TONE_TEXT = {
  gold: "text-gold",
  emerald: "text-emerald-glow",
  mist: "text-mist",
} as const;
const TONE_BORDER = {
  gold: "border-gold/45 bg-gold/[0.06]",
  emerald: "border-emerald-core/40 bg-emerald-core/[0.06]",
  mist: "border-border bg-card/40",
} as const;

function toStatBlock(s: RatedStat): StatBlock {
  return {
    key: s.key,
    label: s.label,
    value: s.value,
    tip: s.meaning,
    how: s.how ?? s.raise,
  } as StatBlock;
}

function toInlineStat(s: RatedStat): InlineStat {
  return {
    key: s.key,
    label: s.label,
    value: s.value,
    tip: s.tip ?? s.meaning,
    how: s.how ?? s.raise,
  };
}

function ReputationRadarHeroInner({ stats: input, title, subtitle, className }: Props) {
  const stats = useMemo(() => enrichStats(input), [input]);
  const ovr = useMemo(() => computeOVR(stats), [stats]);
  const tier = ovrTier(ovr);
  const [active, setActive] = useState<RatedStat | null>(null);
  const toggleStat = (stat: RatedStat) => setActive((prev) => (prev?.key === stat.key ? null : stat));

  return (
    <div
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
      {(title || subtitle) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
            {title ?? "Reputation"}
          </p>
          {subtitle && (
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-mist truncate">
              {subtitle}
            </p>
          )}
        </div>
      )}

      <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        {/* Radar — fixed aspect via AthleteRadar's intrinsic size */}
        <div className="grid place-items-center">
          <div className="relative grid w-[min(100%,292px)] place-items-center py-3">
            <AthleteRadar stats={stats.map(toStatBlock)} size={260} />
            {stats.map((s, i) => {
              const angle = (Math.PI * 2 * i) / stats.length - Math.PI / 2;
              const radius = 124;
              const x = 50 + (Math.cos(angle) * radius) / 2.92;
              const y = 50 + (Math.sin(angle) * radius) / 2.92;
              const selected = active?.key === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleStat(s)}
                  aria-expanded={selected}
                  aria-controls="reputation-inline-stat-explainer"
                  aria-label={`${s.label} ${s.value}. Tap to ${selected ? "collapse" : "learn how it grows"}.`}
                  className={cn(
                    "absolute grid min-h-8 min-w-11 place-items-center rounded-full border px-2 py-1 text-center transition active:scale-[0.96]",
                    selected
                      ? "border-gold bg-gold/15 text-gold"
                      : "border-gold/25 bg-background/75 text-pearl hover:border-gold/60",
                  )}
                  style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -50%)" }}
                >
                  <span className="font-mono text-[8px] uppercase leading-none tracking-[0.16em]">{s.key}</span>
                  <span className="font-display text-[13px] font-black leading-none">{s.value}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* OVR + tier badge */}
        <div className="flex flex-col items-center sm:items-end">
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-mist">OVR</p>
          <p
            className="font-display text-[64px] font-black leading-none text-gold sm:text-[80px]"
            style={{ textShadow: "0 0 28px oklch(0.78 0.17 156 / 0.45)" }}
          >
            {ovr}
          </p>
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

      {/* Stat pills with numeric values */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stats.map((s) => {
          const tone = statTone(s.value);
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => toggleStat(s)}
              aria-expanded={active?.key === s.key}
              aria-controls="reputation-inline-stat-explainer"
              className={cn(
                "group flex items-center justify-between rounded-xl border px-3 py-2 text-left transition active:scale-[0.97]",
                TONE_BORDER[tone],
                active?.key === s.key && "ring-1 ring-gold/70",
              )}
              aria-label={`${s.label} ${s.value}. Tap to learn how it grows.`}
            >
              <div className="min-w-0">
                <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">{s.key}</p>
                <p className="truncate font-display text-[12px] font-bold uppercase tracking-[0.08em] text-pearl">
                  {s.label}
                </p>
              </div>
              <p
                className={cn(
                  "ml-3 shrink-0 font-display text-[22px] font-black leading-none",
                  TONE_TEXT[tone],
                )}
              >
                {s.value}
              </p>
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        {active ? (
          <InlineStatExplainer
            id="reputation-inline-stat-explainer"
            stat={toInlineStat(active)}
            onCollapse={() => setActive(null)}
          />
        ) : (
          <p id="reputation-inline-stat-explainer" className="text-center text-[11px] text-mist">
            Tap a stat to see what it means and how to raise it.
          </p>
        )}
      </div>
    </div>
  );
}

export const ReputationRadarHero = memo(ReputationRadarHeroInner);
