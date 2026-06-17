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

export type DisplayTier = "free" | "plus" | "pro" | "elite";

const RING_BG: Record<DisplayTier, string> = {
  free: "linear-gradient(135deg, oklch(0.32 0 0) 0%, oklch(0.42 0 0) 100%)",
  plus: "linear-gradient(135deg, oklch(0.88 0.16 84) 0%, oklch(0.62 0.12 82) 100%)",
  pro: "conic-gradient(from 0deg, oklch(0.86 0.10 200), oklch(0.78 0.17 156), oklch(0.88 0.16 84), oklch(0.82 0.14 320), oklch(0.86 0.10 200))",
  elite:
    "conic-gradient(from 0deg, oklch(0.92 0.16 84), oklch(0.78 0.17 156), oklch(0.92 0.16 84), oklch(0.62 0.18 30), oklch(0.92 0.16 84))",
};

export function AvatarTier({
  userId,
  avatarUrl,
  displayName,
  tier = "free",
  size = 32,
  noOpen,
}: {
  userId: string | null | undefined;
  avatarUrl?: string | null;
  displayName?: string | null;
  tier?: DisplayTier;
  size?: number;
  noOpen?: boolean;
}) {
  const ringWidth = tier === "free" ? 1 : 2;
  const outer = size + ringWidth * 2;
  const animates = tier !== "free";
  const ringSpin = tier === "pro";
  const sheen = tier === "plus" || tier === "elite";

  return (
    <div
      className="relative inline-block shrink-0"
      style={{ width: outer, height: outer }}
    >
      <div
        aria-hidden
        className={`absolute inset-0 rounded-full ${ringSpin ? "tier-ring-spin motion-reduce:[animation:none]" : ""}`}
        style={{ background: RING_BG[tier] }}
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
      <div
        className="absolute rounded-full bg-background"
        style={{ inset: ringWidth }}
      >
        <PlayerAvatar
          userId={userId}
          avatarUrl={avatarUrl}
          displayName={displayName}
          size={size}
          noOpen={noOpen}
        />
      </div>
      {tier === "elite" && (
        <span
          aria-label="Elite member"
          className="absolute -top-1 -right-1 grid place-items-center rounded-full bg-background text-[10px] leading-none"
          style={{ width: 14, height: 14 }}
        >
          👑
        </span>
      )}
      {animates && (
        <style>{`
          @keyframes tier-ring-spin { to { transform: rotate(360deg); } }
          @keyframes tier-ring-sheen {
            0% { transform: translateX(-120%); }
            100% { transform: translateX(120%); }
          }
          .tier-ring-spin { animation: tier-ring-spin 5s linear infinite; will-change: transform; }
          .tier-ring-sheen { animation: tier-ring-sheen 4s ease-in-out infinite; will-change: transform; }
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
  return value === "plus" || value === "pro" || value === "elite"
    ? value
    : "free";
}
