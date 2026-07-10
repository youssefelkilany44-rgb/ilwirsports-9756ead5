/**
 * CountUpStatTile — premium stat tile with count-up on mount.
 * Respects prefers-reduced-motion (renders final value immediately).
 */
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

type Props = {
  label: string;
  value: number;
  suffix?: string;
  hint?: string;
  icon?: React.ReactNode;
  duration?: number;
  className?: string;
  accent?: "emerald" | "gold" | "sapphire";
};

const ACCENTS = {
  emerald: "text-emerald-glow border-emerald-glow/25",
  gold: "text-gold border-gold/30",
  sapphire: "text-sky-300 border-sky-300/25",
} as const;

export function CountUpStatTile({
  label,
  value,
  suffix,
  hint,
  icon,
  duration = 900,
  className,
  accent = "emerald",
}: Props) {
  const rm = useReducedMotion();
  const [display, setDisplay] = useState<number>(rm ? value : 0);

  useEffect(() => {
    if (rm) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const from = 0;
    const to = value;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, rm]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className={cn(
        "flex flex-col gap-1 rounded-2xl border bg-card/50 p-4 backdrop-blur-md",
        ACCENTS[accent],
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">{label}</span>
        {icon && <span className="opacity-80">{icon}</span>}
      </div>
      <div className="font-display text-2xl font-bold text-pearl tabular-nums">
        {display.toLocaleString()}
        {suffix && <span className="ml-1 text-sm font-semibold text-mist">{suffix}</span>}
      </div>
      {hint && <p className="text-[11px] text-mist/80">{hint}</p>}
    </motion.div>
  );
}
