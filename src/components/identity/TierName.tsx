/**
 * TierName — display name with tier-colored gradient + subtle shine sweep.
 *
 *   - free  → plain bold text in muted/pearl
 *   - plus  → gold gradient + slow sheen
 *   - pro   → holographic gradient (teal→violet→gold→blue) + slow sheen
 *   - elite → richer gold gradient + slow sheen
 *
 * Reduced motion → solid tier color, bold weight, no animation.
 *
 * Verified seam: when `verified` is true, a `<VerifiedTick />` is rendered
 * immediately after the name. This is the SINGLE place to wire the blue
 * tick — every surface that renders names through TierName inherits it for
 * free, as soon as its data layer selects `profiles.is_verified`.
 */
import { asDisplayTier, type DisplayTier } from "./AvatarTier";
import { TIER_THEME } from "@/lib/tier-theme";
import { useThemePrefsStore } from "@/lib/theme-prefs";
import { VerifiedTick, type VerifiedTickSize, type VerifiedTickVariant } from "./VerifiedTick";

export function TierName({
  name,
  tier,
  className = "",
  fallbackColor,
  verified = false,
  verifiedSize = "sm",
  verifiedVariant,
  verifiedTrigger = null,
}: {
  name: string | null | undefined;
  tier: DisplayTier | string | null | undefined;
  className?: string;
  /** Tailwind text color class used when tier === 'free' (e.g. 'text-pearl'). */
  fallbackColor?: string;
  verified?: boolean | null;
  verifiedSize?: VerifiedTickSize;
  verifiedVariant?: VerifiedTickVariant;
  /**
   * `profiles.verified_trigger`. A self check-in sets `is_verified` with `'qr_checkin'`, which is
   * attendance and not identity, so it must not render as the identity tick. Pass the raw value
   * through from the data layer and let the tick decide; only pass `verifiedVariant` explicitly
   * to override (gold for officials).
   */
  verifiedTrigger?: string | null;
}) {
  const t = asDisplayTier(tier);
  const mode = useThemePrefsStore((s) => s.mode);
  const label = name ?? "Player";
  const tick = verified ? (
    <VerifiedTick
      size={verifiedSize}
      variant={verifiedVariant ?? (verifiedTrigger === "qr_checkin" ? "attendance" : "blue")}
      className="ml-1"
    />
  ) : null;

  if (t === "free") {
    return (
      <span
        className={`inline-flex min-w-0 max-w-full items-center font-bold ${fallbackColor ?? ""} ${className}`}
      >
        <span className="min-w-0 truncate">{label}</span>
        {tick}
      </span>
    );
  }
  const gradient = mode === "day" ? TIER_THEME[t].textGradientLight : TIER_THEME[t].textGradient;
  return (
    <span className={`inline-flex min-w-0 max-w-full items-center ${className}`}>
      <span
        className="tier-name-shine relative inline-block min-w-0 truncate bg-clip-text font-bold text-transparent motion-reduce:[animation:none]"
        style={{
          backgroundImage: gradient,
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
      {tick}
    </span>
  );
}
