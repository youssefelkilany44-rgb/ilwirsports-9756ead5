import { Lock, Unlock } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Access badge for session cards.
 *
 * - "open"    → emerald, label "Open".
 * - "private" → amber, label "Private".
 *
 * Static-premium pass: removed the infinite breathing scale + glow loop that
 * ran on every card in every list. The chip still reads clearly via colour,
 * icon, and a subtle static glow.
 */
export function AccessChip({
  access,
  size = "sm",
  className,
  joinsLocked = false,
}: {
  access?: string | null;
  size?: "xs" | "sm";
  className?: string;
  /**
   * When true, overrides the Open/Private label with a red "Locked" chip
   * so the session card + list reflect the host's joins_locked truth.
   */
  joinsLocked?: boolean | null;
}) {
  const isPrivate = access === "private";
  const isLocked = !!joinsLocked;
  const Icon = isLocked ? Lock : isPrivate ? Lock : Unlock;
  const label = isLocked ? "Locked" : isPrivate ? "Private" : "Open";

  const palette = isLocked
    ? {
        ring: "border-rose-400/50",
        bg: "bg-rose-500/10",
        text: "text-rose-200",
        glow: "oklch(0.75 0.18 20)",
      }
    : isPrivate
      ? {
          ring: "border-amber-300/40",
          bg: "bg-amber-300/10",
          text: "text-amber-200",
          glow: "oklch(0.92 0.16 85)",
        }
      : {
          ring: "border-emerald-core/40",
          bg: "bg-emerald-core/10",
          text: "text-emerald-glow",
          glow: "oklch(0.88 0.18 165)",
        };

  const sizing = size === "xs" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]";

  return (
    <span
      className={cn(
        "relative inline-flex items-center gap-1 overflow-hidden rounded-full border font-semibold uppercase tracking-[0.2em]",
        palette.ring,
        palette.bg,
        palette.text,
        sizing,
        className,
      )}
    >
      <Icon className={cn(size === "xs" ? "h-2.5 w-2.5" : "h-3 w-3")} />
      <span className="relative z-10">{label}</span>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-full opacity-60"
        style={{
          background: `radial-gradient(60% 80% at 50% 50%, color-mix(in oklab, ${palette.glow} 22%, transparent) 0%, transparent 70%)`,
        }}
      />
    </span>
  );
}
