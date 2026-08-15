import { motion, useReducedMotion } from "framer-motion";
import { useI18n } from "@/lib/i18n";

type Props = { cells: number[] }; // length 84 (12 weeks × 7 days)

export function SessionHeatmap({ cells }: Props) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const max = Math.max(1, ...cells);
  const weeks = Array.from({ length: 12 }, (_, w) => cells.slice(w * 7, w * 7 + 7));

  return (
    <div className="rounded-2xl border border-gold/25 bg-background/40 p-4 backdrop-blur-md">
      <div className="mb-3 flex items-center justify-between">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
          {t("profile.section.sessionActivity")}
        </p>
        <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{t("profile.stats.weeks")}</p>
      </div>
      <div className="flex gap-[3px]">
        {weeks.map((wk, wi) => (
          <div key={wi} className="flex flex-1 flex-col gap-[3px]">
            {wk.map((v, di) => {
              const intensity = v === 0 ? 0 : 0.25 + (v / max) * 0.75;
              return (
                <motion.div
                  key={di}
                  initial={reduced ? false : { opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: (wi * 7 + di) * 0.004, duration: 0.3 }}
                  className="aspect-square rounded-[3px]"
                  style={{
                    background:
                      v === 0
                        ? "oklch(0.20 0.005 160 / 0.6)"
                        : `oklch(0.78 0.17 156 / ${intensity})`,
                    boxShadow: v > 0 ? "0 0 6px oklch(0.78 0.17 156 / 0.35)" : undefined,
                  }}
                  aria-label={t("profile.stats.sessionsCount", { count: v })}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 text-[10px] text-mist">
        <span>{t("profile.stats.less")}</span>
        {[0.25, 0.5, 0.75, 1].map((i) => (
          <span
            key={i}
            className="h-2 w-3 rounded-sm"
            style={{ background: `oklch(0.78 0.17 156 / ${i})` }}
          />
        ))}
        <span>{t("profile.stats.more")}</span>
      </div>
    </div>
  );
}
