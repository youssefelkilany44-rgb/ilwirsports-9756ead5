import { Lock, Unlock } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Animated Access badge for session cards.
 *
 * - "open"    → emerald, label "Open", subtle shimmer to read as friendly/inviting.
 * - "private" → amber, label "Private", shimmer to draw attention to approval gate.
 *
 * Shimmer is implemented with a moving linear-gradient overlay (no extra CSS file
 * needed thanks to Tailwind's built-in `animate-[shimmer_…]` arbitrary value with
 * the keyframes declared inline via a <style> singleton in styles.css already
 * present, OR we inline a keyframe via `style` + className. To stay self-contained
 * we use Tailwind's built-in `animate-pulse` plus a translating gradient sheen
 * driven by the keyframes defined inline below.
 */
export function AccessChip({
  access,
  size = "sm",
  className,
}: {
  access?: string | null;
  size?: "xs" | "sm";
  className?: string;
}) {
  const isPrivate = access === "private";
  const Icon = isPrivate ? Lock : Unlock;
  const label = isPrivate ? "Private" : "Open";

  const palette = isPrivate
    ? {
        ring: "border-amber-300/40",
        bg: "bg-amber-300/10",
        text: "text-amber-200",
        sheen:
          "linear-gradient(110deg, transparent 30%, color-mix(in oklab, oklch(0.92 0.16 85) 55%, transparent) 50%, transparent 70%)",
      }
    : {
        ring: "border-emerald-core/40",
        bg: "bg-emerald-core/10",
        text: "text-emerald-glow",
        sheen:
          "linear-gradient(110deg, transparent 30%, color-mix(in oklab, oklch(0.88 0.18 165) 55%, transparent) 50%, transparent 70%)",
      };

  const sizing =
    size === "xs"
      ? "px-2 py-0.5 text-[10px]"
      : "px-2.5 py-1 text-[11px]";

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
        className="pointer-events-none absolute inset-0 -translate-x-full"
        style={{
          background: palette.sheen,
          animation: "access-chip-sheen 2.6s linear infinite",
        }}
      />
      <style>{`@keyframes access-chip-sheen{0%{transform:translateX(-100%)}60%{transform:translateX(120%)}100%{transform:translateX(120%)}}`}</style>
    </span>
  );
}
