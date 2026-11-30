import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useI18n } from "@/lib/i18n";

type Props = { cells: number[] }; // length 84 (12 weeks × 7 days)

/**
 * R157 — Day/Night contrast-aware interactive Session Activity Heatmap.
 * Replaces hardcoded dark empty squares with semantic border tokens, adds
 * tap/hover inspection readout and active-day summary stats.
 */
export function SessionHeatmap({ cells }: Props) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const max = Math.max(1, ...cells);
  const weeks = Array.from({ length: 12 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const totalSessions = cells.reduce((acc, v) => acc + (v > 0 ? v : 0), 0);
  const activeDays = cells.filter((v) => v > 0).length;

  const selectedDateLabel = (idx: number) => {
    const daysAgo = Math.max(0, cells.length - 1 - idx);
    const d = new Date(Date.now() - daysAgo * 86_400_000);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  return (
    <div
      data-testid="session-heatmap-card"
      className="rounded-2xl border border-gold/25 bg-card/80 p-4 backdrop-blur-md"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold-ink">
          {t("profile.section.sessionActivity")}
        </p>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-mist tabular-nums">
          {activeDays}d active · {totalSessions} total · {t("profile.stats.weeks")}
        </p>
      </div>

      {selectedIdx !== null && (
        <div
          role="status"
          data-testid="session-heatmap-readout"
          className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-glow/35 bg-emerald-glow/10 px-3 py-1.5 text-[11px] text-pearl"
        >
          <span className="font-semibold">{selectedDateLabel(selectedIdx)}</span>
          <span aria-hidden className="text-mist">·</span>
          <span className="font-mono tabular-nums text-emerald-ink">
            {cells[selectedIdx] ?? 0} {(cells[selectedIdx] ?? 0) === 1 ? "session" : "sessions"}
          </span>
        </div>
      )}

      <div className="flex gap-[3px]">
        {weeks.map((wk, wi) => (
          <div key={wi} className="flex flex-1 flex-col gap-[3px]">
            {wk.map((v, di) => {
              const idx = wi * 7 + di;
              const intensity = v === 0 ? 0 : 0.35 + (v / max) * 0.65;
              const isSelected = selectedIdx === idx;
              return (
                <motion.button
                  key={di}
                  type="button"
                  onClick={() => setSelectedIdx((cur) => (cur === idx ? null : idx))}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  initial={reduced ? false : { opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.003, duration: 0.25 }}
                  className="aspect-square rounded-[3px] border border-border/35 transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
                  style={{
                    background:
                      v === 0
                        ? "color-mix(in oklab, var(--border) 38%, transparent)"
                        : `color-mix(in oklab, var(--emerald-glow) ${Math.round(intensity * 100)}%, transparent)`,
                    boxShadow: isSelected
                      ? "0 0 0 1.5px var(--gold)"
                      : v > 0
                        ? "0 0 6px color-mix(in oklab, var(--emerald-glow) 35%, transparent)"
                        : undefined,
                  }}
                  aria-label={`${selectedDateLabel(idx)}: ${t("profile.stats.sessionsCount", { count: v })}`}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-[10px] text-mist">
        <div className="flex items-center gap-1.5">
          <span>{t("profile.stats.less")}</span>
          {[0.3, 0.55, 0.8, 1].map((i) => (
            <span
              key={i}
              className="h-2.5 w-3 rounded-sm border border-border/30"
              style={{
                background: `color-mix(in oklab, var(--emerald-glow) ${Math.round(i * 100)}%, transparent)`,
              }}
            />
          ))}
          <span>{t("profile.stats.more")}</span>
        </div>
        <span className="text-[10px] text-mist/80">Tap any square to inspect</span>
      </div>
    </div>
  );
}
