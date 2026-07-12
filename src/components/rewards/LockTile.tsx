/**
 * Shared "Unlock at Lv N" pill used by the XP guidance ladder AND the
 * /rewards page locked tiers — so both surfaces show the exact same
 * ornate ladder (Lv3 simple → Lv30 most ornate).
 *
 * Pure presentation; no logic.
 */
import { Lock, Sparkle, Gem, Crown } from "lucide-react";
import { cn } from "@/lib/utils";

export function LockTile({ level, className }: { level: number; className?: string }) {
  const tier =
    level >= 30
      ? "legend"
      : level >= 20
        ? "champion"
        : level >= 12
          ? "vanguard"
          : level >= 6
            ? "plus"
            : "rising";
  const cfg = {
    rising: {
      ring: "ring-gold/30",
      grad: "from-zinc-700/40 to-zinc-900/40",
      icon: Lock,
      accent: "text-mist",
    },
    plus: {
      ring: "ring-gold/40",
      grad: "from-amber-700/30 to-zinc-900/40",
      icon: Lock,
      accent: "text-gold/80",
    },
    vanguard: {
      ring: "ring-gold/60",
      grad: "from-amber-600/40 to-amber-900/50",
      icon: Sparkle,
      accent: "text-gold",
    },
    champion: {
      ring: "ring-gold/80",
      grad: "from-amber-500/50 to-amber-800/60",
      icon: Gem,
      accent: "text-gold",
    },
    legend: {
      ring: "ring-gold",
      grad: "from-amber-300/70 via-amber-500/60 to-amber-900/70",
      icon: Crown,
      accent: "text-gold drop-shadow-[0_0_6px_rgba(255,200,80,0.55)]",
    },
  }[tier];
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br px-2 py-0.5 font-mono text-[10px] font-semibold ring-1",
        cfg.grad,
        cfg.ring,
        cfg.accent,
        className,
      )}
      aria-label={`Locked — unlock at level ${level}`}
    >
      <Icon className="h-3 w-3" />
      Unlock at Lv {level}
    </span>
  );
}
