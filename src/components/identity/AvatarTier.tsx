/**
 * AvatarTier — PlayerAvatar wrapped with a tier-differentiated ring.
 *
 * Tiers (display-only, sourced from `profiles.display_tier`):
 *   - free  → plain subtle ring
 *   - plus  → gold ring
 *   - pro   → holographic conic ring (static; respects reduced-motion policy)
 *   - elite → gold ring + 👑 marker
 *
 * `tier` is NEVER used for gating. It is a presentation hint only.
 */
import { PlayerAvatar } from "./PlayerAvatar";

export type DisplayTier = "free" | "plus" | "pro" | "elite";

const RING_BG: Record<DisplayTier, string> = {
  free: "linear-gradient(135deg, oklch(0.32 0 0) 0%, oklch(0.42 0 0) 100%)",
  plus: "linear-gradient(135deg, oklch(0.88 0.16 84) 0%, oklch(0.62 0.12 82) 100%)",
  pro: "conic-gradient(from 200deg, oklch(0.86 0.10 200), oklch(0.78 0.17 156), oklch(0.88 0.16 84), oklch(0.82 0.14 320), oklch(0.86 0.10 200))",
  elite:
    "conic-gradient(from 140deg, oklch(0.92 0.16 84), oklch(0.78 0.17 156), oklch(0.92 0.16 84), oklch(0.62 0.18 30), oklch(0.92 0.16 84))",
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
  return (
    <div
      className="relative inline-block shrink-0"
      style={{ width: outer, height: outer }}
    >
      <div
        aria-hidden
        className="absolute inset-0 rounded-full"
        style={{ background: RING_BG[tier] }}
      />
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
    </div>
  );
}

/** Normalize any unknown string into a safe DisplayTier. */
export function asDisplayTier(value: unknown): DisplayTier {
  return value === "plus" || value === "pro" || value === "elite"
    ? value
    : "free";
}
