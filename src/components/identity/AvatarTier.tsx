/**
 * AvatarTier — PlayerAvatar wrapped with a tier-differentiated ring.
 *
 * Tiers (display-only, sourced from `profiles.display_tier`):
 *   - free  → plain subtle ring (static)
 *   - plus  → gold ring + slow gold sheen sweep (4s)
 *   - pro   → holographic ring = slowly rotating conic gradient (5s)
 *   - elite → gold ring + 👑 marker + sheen sweep (4s)
 *
 * Animations: CSS transform/opacity only (compositor-friendly), slow (3–5s).
 * `prefers-reduced-motion` → fully static fallback.
 * Owner-approved bounded exception to the static-only motion policy.
 *
 * `tier` is NEVER used for gating. It is a presentation hint only.
 */
import { PlayerAvatar } from "./PlayerAvatar";
import { TIER_THEME } from "@/lib/tier-theme";

export type DisplayTier = "free" | "plus" | "pro" | "elite";

export function AvatarTier({
  userId,
  avatarUrl,
  displayName,
  tier = "free",
  size = 32,
  noOpen,
  level,
  verified,
}: {
  userId: string | null | undefined;
  avatarUrl?: string | null;
  displayName?: string | null;
  tier?: DisplayTier;
  size?: number;
  noOpen?: boolean;
  level?: number | null;
  verified?: boolean;
}) {
  const theme = TIER_THEME[tier];
  const ringWidth = tier === "free" ? 1 : 2;
  const outer = size + ringWidth * 2;
  const animates = theme.sheen !== "none";
  const ringSpin = theme.sheen === "spin" || theme.sheen === "aurora";
  const sheen = theme.sheen === "sweep";
  const isAurora = theme.sheen === "aurora";

  return (
    <div className="relative inline-block shrink-0" style={{ width: outer, height: outer }}>
      {isAurora && (
        <div
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{ background: "#0B1020" }}
        />
      )}
      <div
        aria-hidden
        className={`absolute inset-0 rounded-full ${ringSpin ? "tier-ring-spin motion-reduce:[animation:none]" : ""}`}
        style={{
          background: theme.ringGradient,
          boxShadow: theme.sheen !== "none" ? `0 0 14px -2px ${theme.glow}` : undefined,
          opacity: isAurora ? 0.95 : 1,
        }}
      />
      {sheen && (
        <div
          aria-hidden
          className="absolute inset-0 overflow-hidden rounded-full pointer-events-none"
        >
          <div
            className="absolute inset-0 tier-ring-sheen motion-reduce:[animation:none]"
            style={{
              background:
                "linear-gradient(115deg, transparent 38%, rgba(255,255,255,0.55) 50%, transparent 62%)",
              mixBlendMode: "overlay",
            }}
          />
        </div>
      )}
      <div className="absolute rounded-full bg-background" style={{ inset: ringWidth }}>
        <PlayerAvatar
          userId={userId}
          avatarUrl={avatarUrl}
          displayName={displayName}
          size={size}
          ringClassName="ring-0"
          noOpen={noOpen}
          level={level}
          verified={verified}
        />
      </div>
      {tier === "elite" && (
        <span
          aria-label="Elite member"
          aria-hidden
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 leading-none select-none"
          style={{
            top: -Math.max(10, Math.round(size * 0.34)),
            fontSize: Math.max(14, Math.round(size * 0.42)),
            filter:
              "drop-shadow(0 2px 3px rgba(0,0,0,0.55)) drop-shadow(0 0 6px rgba(255,210,90,0.75))",
          }}
        >
          👑
        </span>
      )}
      {animates && (
        <style>{`
          @keyframes tier-ring-spin { to { transform: rotate(360deg); } }
          @keyframes tier-ring-sheen {
            0% { transform: translateX(-130%); }
            60% { transform: translateX(130%); }
            100% { transform: translateX(130%); }
          }
          .tier-ring-spin { animation: tier-ring-spin 3s linear infinite; will-change: transform; }
          .tier-ring-sheen { animation: tier-ring-sheen 2.6s ease-in-out infinite; will-change: transform; }
          @media (prefers-reduced-motion: reduce) {
            .tier-ring-spin, .tier-ring-sheen { animation: none !important; }
          }
        `}</style>
      )}
    </div>
  );
}

/** Normalize any unknown string into a safe DisplayTier. */
export function asDisplayTier(value: unknown): DisplayTier {
  return value === "plus" || value === "pro" || value === "elite" ? value : "free";
}
