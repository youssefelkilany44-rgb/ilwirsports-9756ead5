import * as React from "react";
import { cn } from "@/lib/utils";
import type { PillarId, PillarTier } from "@/lib/pillars";

const raw = import.meta.glob("@/assets/pillar-badges/badge-*.svg", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

const art: Record<string, string> = {};
for (const [path, svg] of Object.entries(raw)) {
  const m = path.match(/badge-([a-z]+-(?:bronze|silver|gold))\.svg$/);
  if (m) art[m[1]] = svg;
}

const SHIELD = "M44 7 L72.5 15.5 V41 C72.5 60.5 61 72.5 44 80.5 C27 72.5 15.5 60.5 15.5 41 V15.5 Z";
const TIER_TINT: Record<PillarTier, string> = { bronze: "#b57a45", silver: "#dde4ec", gold: "#f0cd78" };

/**
 * Pillar shield. `animateUnlock` plays the one-shot unlock (1.0s rim-light sweep,
 * 0.3s arrival, haptic). Reduced motion: 200ms crossfade, no sweep or scale.
 */
export function PillarBadge({
  pillar,
  tier,
  earned,
  animateUnlock = false,
  size = 64,
  className,
}: {
  pillar: PillarId;
  tier: PillarTier;
  earned: boolean;
  animateUnlock?: boolean;
  size?: number;
  className?: string;
}) {
  const svg = art[`${pillar}-${tier}`];
  const play = earned && animateUnlock;

  React.useEffect(() => {
    if (!play) return;
    try {
      navigator.vibrate?.(12);
    } catch {
      /* haptics unavailable */
    }
  }, [play]);

  if (!svg) return null;
  return (
    <span
      className={cn("pillar-badge relative inline-block", play && "badge-unlock", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${pillar} ${tier}${earned ? "" : " (locked)"}`}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-0 transition-[filter,opacity] duration-200 ease-out [&>svg]:h-full [&>svg]:w-full",
          !earned && "opacity-60 grayscale brightness-[0.55]",
        )}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {play && (
        <svg aria-hidden viewBox="0 0 88 88" className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <mask id={`rim-${pillar}-${tier}`}>
              <path d={SHIELD} fill="none" stroke="#fff" strokeWidth="3" />
            </mask>
          </defs>
          <g mask={`url(#rim-${pillar}-${tier})`} style={{ mixBlendMode: "screen" }} className="sweep-wrap">
            <path d={SHIELD} pathLength={100} fill="none" stroke={TIER_TINT[tier]} strokeWidth="1.5" className="sweep" />
            <path d={SHIELD} pathLength={100} fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="3.5" className="sweep" />
          </g>
        </svg>
      )}
    </span>
  );
}
