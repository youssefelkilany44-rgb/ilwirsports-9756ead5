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
        "relative inline-flex items-center gap-1 overflow-hidden rounded-full border border-amber-200/65 font-semibold uppercase tracking-[0.2em] text-amber-100 shadow-[inset_0_1px_0_rgba(255,243,205,.35)] backdrop-blur",
        "bg-[linear-gradient(112deg,rgba(73,52,19,.6),rgba(169,122,42,.46),rgba(255,221,133,.24),rgba(83,56,20,.68))]",
        dims,
        className,
      )}
      title={showTooltip ? "Golden Session · +60 XP for eligible non-host players after verified attendance." : undefined}
      aria-label="Golden Session · +60 XP after eligible non-host attendance"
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
