import * as React from "react";

import { cn } from "@/lib/utils";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * Premium Golden Session badge.
 *
 * Subtle gold gradient + one-shot shimmer (no infinite animation — motion
 * policy compliant). Reduced-motion users get a static pill.
 *
 * Tooltip line: "Golden Session — check in to earn bonus XP."
 */
export function GoldenBadge({
  size = "sm",
  className,
  showTooltip = false,
}: {
  size?: "sm" | "md";
  className?: string;
  showTooltip?: boolean;
}) {
  const { reduced } = useMotionPreference();
  const dims = size === "md" ? "px-3 py-1.5 text-[11px]" : "px-2.5 py-1 text-[10px]";

  return (
    <span
      className={cn(
        "relative inline-flex items-center gap-1 overflow-hidden rounded-full border border-gold/50 font-semibold uppercase tracking-[0.2em] text-gold backdrop-blur",
        "bg-[linear-gradient(110deg,oklch(0.72_0.15_85/0.18),oklch(0.85_0.18_90/0.28),oklch(0.72_0.15_85/0.18))]",
        dims,
        className,
      )}
      title={showTooltip ? "Golden Session — check in to earn bonus XP." : undefined}
      aria-label="Golden Session — check in to earn bonus XP"
    >
      <DiamondIcon className="h-3 w-3 shrink-0" aria-hidden />
      <span>Golden</span>
      {!reduced && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-gold/40 to-transparent"
          style={{
            // one-shot only; no infinite loop
            animation: "ilwir-shimmer-sweep 1.6s ease-out 1 forwards",
          }}
        />
      )}
    </span>
  );
}
