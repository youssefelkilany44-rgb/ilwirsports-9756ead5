import { motion, useReducedMotion } from "framer-motion";
import type { StatBlock } from "@/lib/athlete-stats.functions";

type Props = { stats: StatBlock[]; size?: number };

export function AthleteRadar({ stats, size = 220 }: Props) {
  const reduced = useReducedMotion();
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 22;
  const n = stats.length;

  const point = (i: number, v: number) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    const rad = (v / 99) * r;
    return [cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad];
  };
  const ringPath = (frac: number) =>
    Array.from({ length: n })
      .map((_, i) => {
        const a = (Math.PI * 2 * i) / n - Math.PI / 2;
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
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
      <defs>
        <radialGradient id="radarFill" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="oklch(0.78 0.17 156 / 0.55)" />
          <stop offset="100%" stopColor="oklch(0.78 0.12 82 / 0.15)" />
        </radialGradient>
        <linearGradient id="radarStroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="oklch(0.78 0.17 156)" />
          <stop offset="100%" stopColor="oklch(0.86 0.08 84)" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <path
          key={f}
          d={ringPath(f)}
          fill="none"
          stroke="oklch(0.78 0.12 82 / 0.18)"
          strokeWidth={1}
        />
      ))}
      {stats.map((_, i) => {
        const a = (Math.PI * 2 * i) / n - Math.PI / 2;
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={cx + Math.cos(a) * r}
            y2={cy + Math.sin(a) * r}
            stroke="oklch(0.78 0.12 82 / 0.15)"
            strokeWidth={1}
          />
        );
      })}
      <motion.path
        d={dataPath}
        fill="url(#radarFill)"
        stroke="url(#radarStroke)"
        strokeWidth={1.5}
        initial={reduced ? false : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        style={{ filter: "drop-shadow(0 0 10px oklch(0.78 0.17 156 / 0.35))" }}
      />
      {stats.map((s, i) => {
        const a = (Math.PI * 2 * i) / n - Math.PI / 2;
        const lx = cx + Math.cos(a) * (r + 14);
        const ly = cy + Math.sin(a) * (r + 14);
        return (
          <text
            key={s.key}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-gold"
            style={{ font: "700 10px ui-monospace, monospace", letterSpacing: "0.18em" }}
          >
            {s.key}
          </text>
        );
      })}
    </svg>
  );
}
