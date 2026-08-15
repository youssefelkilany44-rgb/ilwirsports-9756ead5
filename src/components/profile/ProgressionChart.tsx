import { motion, useReducedMotion } from "framer-motion";
import { useI18n } from "@/lib/i18n";

type Props = { data: { week: string; xp: number }[] };

export function ProgressionChart({ data }: Props) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const max = Math.max(1, ...data.map((d) => d.xp));
  const w = 320;
  const h = 90;
  const stepX = w / Math.max(1, data.length - 1);
  const pts = data.map((d, i) => [i * stepX, h - (d.xp / max) * (h - 8) - 4]);
  const linePath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;

  return (
    <div className="rounded-2xl border border-gold/25 bg-background/40 p-4 backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
          {t("profile.section.recentProgression")}
        </p>
        <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{t("profile.stats.xpWeeks")}</p>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full">
        <defs>
          <linearGradient id="progFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="oklch(0.78 0.17 156 / 0.55)" />
            <stop offset="100%" stopColor="oklch(0.78 0.17 156 / 0)" />
          </linearGradient>
        </defs>
        <motion.path
          d={areaPath}
          fill="url(#progFill)"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.7 }}
        />
        <motion.path
          d={linePath}
          fill="none"
          stroke="oklch(0.86 0.08 84)"
          strokeWidth={1.8}
          strokeLinecap="round"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: "drop-shadow(0 0 6px oklch(0.86 0.08 84 / 0.5))" }}
        />
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={2.5} fill="oklch(0.78 0.17 156)" />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[9px] uppercase tracking-[0.16em] text-mist">
        <span>{data[0]?.week}</span>
        <span>{data[data.length - 1]?.week}</span>
      </div>
    </div>
  );
}
