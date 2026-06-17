/**
 * TierName — display name with tier-colored gradient + subtle shine sweep.
 *
 *   - free  → plain bold text in muted/pearl
 *   - plus  → gold gradient + slow sheen
 *   - pro   → holographic gradient (teal→violet→gold→blue) + slow sheen
 *   - elite → richer gold gradient + slow sheen
 *
 * Reduced motion → solid tier color, bold weight, no animation.
 * Used by ChatBubble (sender name) and DM header. Presentation only.
 */
import { asDisplayTier, type DisplayTier } from "./AvatarTier";

const TIER_BG: Record<DisplayTier, string> = {
  free: "",
  plus: "linear-gradient(90deg, oklch(0.92 0.16 84), oklch(0.78 0.14 82), oklch(0.92 0.16 84))",
  pro: "linear-gradient(90deg, oklch(0.86 0.10 200), oklch(0.78 0.17 156), oklch(0.88 0.16 84), oklch(0.82 0.14 320), oklch(0.86 0.10 200))",
  elite:
    "linear-gradient(90deg, oklch(0.92 0.16 84), oklch(0.78 0.17 156), oklch(0.92 0.16 84), oklch(0.62 0.18 30), oklch(0.92 0.16 84))",
};

export function TierName({
  name,
  tier,
  className = "",
  fallbackColor,
}: {
  name: string | null | undefined;
  tier: DisplayTier | string | null | undefined;
  className?: string;
  /** Tailwind text color class used when tier === 'free' (e.g. 'text-pearl'). */
  fallbackColor?: string;
}) {
  const t = asDisplayTier(tier);
  const label = name ?? "Player";
  if (t === "free") {
    return (
      <span className={`font-bold ${fallbackColor ?? ""} ${className}`}>{label}</span>
    );
  }
  return (
    <span
      className={`relative inline-block font-bold bg-clip-text text-transparent tier-name-shine motion-reduce:[animation:none] ${className}`}
      style={{
        backgroundImage: TIER_BG[t],
        backgroundSize: "200% 100%",
      }}
    >
      {label}
      <style>{`
        @keyframes tier-name-shine {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        .tier-name-shine { animation: tier-name-shine 4s linear infinite; will-change: background-position; }
        @media (prefers-reduced-motion: reduce) {
          .tier-name-shine { animation: none !important; }
        }
      `}</style>
    </span>
  );
}
