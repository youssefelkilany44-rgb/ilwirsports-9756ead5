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
import { useI18n } from "@/lib/i18n";
import { AthleteRadar } from "@/components/profile/AthleteRadar";
import { InlineStatExplainer, type InlineStat } from "@/components/profile/InlineStatExplainer";
import { enrichStats, statTone, type RatedStat, type StatKey } from "@/lib/stat-meta";
import type { StatBlock } from "@/lib/athlete-stats.functions";
import { cn } from "@/lib/utils";

type InputStat = {
  key: StatKey | string;
  value: number;
  label?: string;
  tip?: string;
  how?: string;
};

type Props = {
  stats: InputStat[];
  ovr: number;
  tier: { label: string; tone: "gold" | "emerald" | "mist" };
  title?: string;
  subtitle?: string;
  className?: string;
  isSelf?: boolean;
  playerName?: string;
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

function possessiveName(name?: string) {
  const safe = (name ?? "This player").trim() || "This player";
  return `${safe}'s`;
}

function ReputationRadarHeroInner({
  stats: input,
  ovr,
  tier,
  title,
  subtitle,
  className,
  isSelf = true,
  playerName,
}: Props) {
  const { t } = useI18n();
  const stats = useMemo(() => enrichStats(input), [input]);
  // Divergence guard: self (athlete-stats.functions) and public
  // (reputation-public.functions) MUST feed the same 6 canonical keys from
  // the single server-side reputation compute. This component displays the
  // server-provided OVR/tier and never recomputes reputation locally.
  useMemo(() => {
    if (typeof window === "undefined") return;
    const expected: StatKey[] = ["PAC", "DIS", "ATT", "IMM", "ENG", "STA"];
    const got = new Set(stats.map((s) => s.key));
    const missing = expected.filter((k) => !got.has(k));
    const extra = stats.map((s) => s.key).filter((k) => !expected.includes(k as StatKey));
    if (missing.length || extra.length) {
      console.warn("[ReputationRadar] OVR input shape drift", {
        missing,
        extra,
      });
    }
  }, [stats]);
  const [active, setActive] = useState<RatedStat | null>(null);
  const [ovrOpen, setOvrOpen] = useState(false);
  const toggleStat = (stat: RatedStat) =>
    setActive((prev) => (prev?.key === stat.key ? null : stat));

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-3xl border border-gold/25 p-4 sm:p-6",
        className,
      )}
      style={{
        background: "var(--surface-hero-radar)",
      }}
    >
      {(title || subtitle) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
            {title ?? "Reputation"}
          </p>
          {subtitle && (
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-mist break-words leading-snug">
              {subtitle}
            </p>
          )}
        </div>
      )}

      <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8">
        {/* Radar — SVG owns axis labels which extend ~14px beyond the SVG
            bounds (overflow-visible). The wrapper reserves horizontal padding
            so the STA/DIS labels never clip or collide with the adjacent OVR
            column or container edge. */}
        <div className="grid min-w-0 place-items-center">
          <div
            className="relative grid w-full max-w-[292px] min-w-0 place-items-center px-5 py-3"
            style={{ minHeight: 268 }}
          >
            <AthleteRadar stats={stats.map(toStatBlock)} size={244} />
          </div>
        </div>

        {/* OVR + tier badge */}
        <div className="flex min-w-0 flex-col items-center sm:items-end">
          <button
            id="reputation-ovr-toggle"
            type="button"
            onClick={() => setOvrOpen((v) => !v)}
            aria-expanded={ovrOpen}
            aria-controls="reputation-ovr-breakdown"
            className="group relative flex min-h-11 flex-col items-center overflow-hidden rounded-2xl border border-gold/45 bg-gradient-to-b from-gold/15 via-card/70 to-card/35 px-4 py-3 shadow-[0_14px_32px_-18px_rgba(212,175,55,0.8),inset_0_1px_0_rgba(255,255,255,0.12)] transition hover:-translate-y-0.5 hover:border-gold/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/70 sm:items-end"
            aria-label={t("profile.radar.overallRating", { ovr })}
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-mist">
              OVR · tap for breakdown
            </p>
            <p
              className="font-display text-[56px] font-black leading-none text-gold sm:text-[80px]"
              style={{ textShadow: "0 0 28px oklch(0.78 0.17 156 / 0.45)" }}
            >
              {ovr}
            </p>
            <span
              className={cn(
                "mt-2 max-w-full truncate rounded-full border px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.22em]",
                TONE_BORDER[tier.tone],
                TONE_TEXT[tier.tone],
              )}
            >
              {tier.label}
            </span>
            <span
              data-testid="reputation-ovr-inspect-pill"
              className="mt-2.5 inline-flex items-center gap-1 rounded-full border border-gold/45 bg-gold/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-gold-ink transition group-hover:bg-gold/25"
            >
              <span>{ovrOpen ? "Hide breakdown" : "Inspect rating"}</span>
              <span
                aria-hidden="true"
                className={cn("inline-block transition-transform duration-200", ovrOpen && "rotate-180")}
              >
                ▾
              </span>
            </span>
          </button>
        </div>
      </div>

      {ovrOpen && <OvrBreakdownPanel stats={stats} ovr={ovr} />}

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
                <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">
                  {s.key}
                </p>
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
            isSelf={isSelf}
            playerName={playerName}
          />
        ) : (
          <p id="reputation-inline-stat-explainer" className="text-center text-[11px] text-mist">
            {isSelf
              ? t("profile.radar.tapStat")
              : `Tap a stat to see what it means for ${(playerName ?? "this player").trim() || "this player"}.`}
          </p>
        )}
      </div>

      <OvrExplainer ovr={ovr} stats={stats} isSelf={isSelf} playerName={playerName} />
      <ReputationDebugOverlay ovr={ovr} tier={tier} stats={stats} />
    </div>
  );
}

// ── OVR breakdown — full transparency on how OVR is derived from the six
// canonical axes. Mirrors the weights used by computeOVR() in stat-meta.ts:
// ATT ×1.1, ENG ×0.9, all others ×1.0. Shown inline (no portal / modal) so
// the explainer never overlays the radar or adjacent cards.
const OVR_WEIGHTS: Record<StatKey, number> = {
  ATT: 1.1,
  PAC: 1.0,
  STA: 1.0,
  ENG: 0.9,
  DIS: 1.0,
  IMM: 1.0,
};

function OvrBreakdownPanel({ stats, ovr }: { stats: RatedStat[]; ovr: number }) {
  const totalWeight = stats.reduce((a, s) => a + (OVR_WEIGHTS[s.key] ?? 1), 0);
  const rows = stats.map((s) => {
    const w = OVR_WEIGHTS[s.key] ?? 1;
    const contribution = (s.value * w) / totalWeight;
    const sharePct = totalWeight > 0 ? (w / totalWeight) * 100 : 0;
    return { ...s, weight: w, contribution, sharePct };
  });
  return (
    <div
      id="reputation-ovr-breakdown"
      role="region"
      aria-label="OVR breakdown"
      className="mt-3 rounded-2xl border border-gold/30 bg-onyx/80 p-3"
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-gold">
        How OVR = {ovr} is calculated
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-mist">
        Weighted average of the six axes. Attack counts a touch more (×1.1), Engagement a touch less
        (×0.9), the rest equal (×1.0).
      </p>
      <ul className="mt-2 space-y-1.5" aria-label="Axis contributions to OVR">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2">
            <span
              className="w-10 font-mono text-[10px] uppercase tracking-[0.18em] text-mist"
              aria-hidden
            >
              {r.key}
            </span>
            <div
              className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/5"
              role="progressbar"
              aria-label={`${r.label} value ${r.value} of 99, weight ${r.weight}, contributes ${r.contribution.toFixed(1)} to OVR`}
              aria-valuenow={r.value}
              aria-valuemin={0}
              aria-valuemax={99}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-glow to-gold"
                style={{ width: `${Math.max(2, Math.min(100, r.value))}%` }}
              />
            </div>
            <span className="w-12 text-right font-mono text-[10px] text-mist" aria-hidden>
              {r.value} ×{r.weight}
            </span>
            <span
              className="w-10 text-right font-display text-[11px] font-bold text-pearl"
              aria-hidden
            >
              +{r.contribution.toFixed(1)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] text-mist">
        Sum ÷ {totalWeight.toFixed(1)} (weight total) → rounded to{" "}
        <span className="font-bold text-gold">{ovr}</span>.
      </p>
    </div>
  );
}

// ── Dev-only verification overlay. Opt-in via `?repdebug=1` in the URL or
// `localStorage.repdebug = "1"`. Never shown to normal users. Surfaces the
// exact inputs the explainer relies on so visual claims match the math.
function useRepDebugEnabled(): boolean {
  return useMemo(() => {
    if (typeof window === "undefined") return false;
    try {
      const usp = new URLSearchParams(window.location.search);
      if (usp.get("repdebug") === "1") return true;
      return window.localStorage.getItem("repdebug") === "1";
    } catch {
      return false;
    }
  }, []);
}

function ReputationDebugOverlay({
  ovr,
  tier,
  stats,
}: {
  ovr: number;
  tier: { label: string; tone: "gold" | "emerald" | "mist" };
  stats: RatedStat[];
}) {
  const { t } = useI18n();
  const enabled = useRepDebugEnabled();
  if (!enabled) return null;
  const weakest = stats.reduce<RatedStat | null>(
    (lo, s) => (!lo || s.value < lo.value ? s : lo),
    null,
  );
  const dis = stats.find((s) => s.key === "DIS");
  const bucket = !dis
    ? "—"
    : dis.value < 55
      ? "weak (<55)"
      : dis.value < 80
        ? "ok (55–79)"
        : "strong (≥80)";
  return (
    <div className="mt-3 rounded-2xl border border-dashed border-gold/40 bg-onyx/70 p-3 font-mono text-[10px] leading-relaxed text-mist">
      <p className="mb-1 font-bold uppercase tracking-[0.22em] text-gold">repdebug</p>
      <p>
        ovr={ovr} · tier={tier.label} (thresholds 55/70/85)
      </p>
      <p>weakest={weakest ? `${weakest.key}=${weakest.value}` : "—"}</p>
      <p>
        DIS={dis?.value ?? "—"} · attended-ratio bucket: {bucket}
      </p>
      <p>
        stats=
        {stats.map((s) => `${s.key}:${s.value}`).join(" ")}
      </p>
    </div>
  );
}

// ── OVR explainer: weighting, distance-to-next-tier, weakest-axis next action,
// and the hidden Discipline penalty. Static (reduced-motion safe).
const NEXT_TIER: Array<{ min: number; label: string }> = [
  { min: 55, label: "Rising" },
  { min: 70, label: "Strong" },
  { min: 85, label: "Elite" },
];
const AXIS_NEXT_ACTION: Record<StatKey, string> = {
  PAC: "Join a session this week (+~6 PAC).",
  DIS: "Attend what you joined and keep your daily streak (+DIS, avoid −4 no-show).",
  ATT: "Win MVP or host a match (+ATT).",
  IMM: "Host a session or invite a friend (+IMM).",
  ENG: "Log a prayer or finish a weekly mission (+ENG).",
  STA: "Keep your attended ratio high — show up every time (+STA).",
};

function OvrExplainer({
  ovr,
  stats,
  isSelf,
  playerName,
}: {
  ovr: number;
  stats: RatedStat[];
  isSelf: boolean;
  playerName?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const name = (playerName ?? "this player").trim() || "this player";
  const owner = isSelf ? "Your" : possessiveName(playerName);
  const ownerLower = isSelf ? "your" : possessiveName(playerName);
  const next = NEXT_TIER.find((t) => ovr < t.min);
  const weakest = stats.reduce<RatedStat | null>(
    (lo, s) => (!lo || s.value < lo.value ? s : lo),
    null,
  );
  // DIS axis ≈ attended ratio. Surface the no-show penalty as a real, personal
  // signal: warn when discipline is slipping, celebrate when it's strong.
  const dis = stats.find((s) => s.key === "DIS");
  const disBand: "weak" | "ok" | "strong" | null = dis
    ? dis.value < 55
      ? "weak"
      : dis.value < 80
        ? "ok"
        : "strong"
    : null;
  return (
    <div className="mt-4 space-y-2">
      {next && (
        <div className="rounded-2xl border border-gold/25 bg-gold/[0.05] px-3 py-2 text-[12px] text-pearl">
          <span className="font-display font-bold text-gold">{t("common.count.points", { count: next.min - ovr })}</span> {t("rating.from")}{" "}
          <span className="font-bold">{next.label}</span>.
        </div>
      )}
      {weakest && (
        <div className="rounded-2xl border border-emerald-core/30 bg-emerald-core/[0.06] px-3 py-2 text-[12px] text-pearl">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-glow">
            {isSelf ? "Biggest move" : `${possessiveName(playerName)} biggest move`} · {weakest.key}
          </span>
          <p className="mt-0.5">
            {isSelf
              ? (AXIS_NEXT_ACTION[weakest.key] ?? weakest.raise)
              : `${name} can focus on ${weakest.label} to lift this rating next.`}
          </p>
        </div>
      )}
      {disBand === "weak" && dis && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/[0.08] px-3 py-2 text-[11px] text-pearl">
          {owner} Discipline is {dis.value}. Every no-show costs −4.{" "}
          {isSelf ? "Attend what you join" : `${name} can attend joined sessions`} to recover fast.
        </div>
      )}
      {disBand === "ok" && dis && (
        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.05] px-3 py-2 text-[11px] text-pearl">
          {owner} Discipline is {dis.value}. Heads up — joining without attending costs −4 each
          time.
        </div>
      )}
      {disBand === "strong" && dis && (
        <div className="rounded-2xl border border-emerald-core/25 bg-emerald-core/[0.05] px-3 py-2 text-[11px] text-pearl">
          {owner} Discipline is {dis.value} — {ownerLower} attended ratio is strong.{" "}
          {isSelf ? "Keep showing up." : `${name} keeps showing up.`}
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full rounded-2xl border border-border bg-card/30 px-3 py-2 text-left text-[11px] text-mist hover:text-pearl"
      >
        {open
          ? t("profile.radar.hide")
          : isSelf
            ? t("profile.radar.howWorks")
            : `How ${possessiveName(playerName)} rating works`}
      </button>
      {open && (
        <div className="rounded-2xl border border-border bg-card/30 px-3 py-2 text-[11px] leading-relaxed text-mist">
          {owner} OVR is a weighted average of the six axes. Attack counts a touch more (×1.1),
          Engagement a touch less (×0.9), the rest equal (×1.0). Tiers:{" "}
          <span className="text-mist">&lt;55 Developing</span> ·{" "}
          <span className="text-emerald-glow">55–69 Rising</span> ·{" "}
          <span className="text-gold">70–84 Strong</span> ·{" "}
          <span className="text-gold">≥85 Elite</span>.
        </div>
      )}
    </div>
  );
}

export const ReputationRadarHero = memo(ReputationRadarHeroInner);
