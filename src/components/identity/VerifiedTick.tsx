/**
 * VerifiedTick — small blue checkmark badge shown next to a verified user's
 * display name across the app. Single source of truth: this component owns
 * the visual, the tooltip, and the size scale. Surfaces opt-in by passing
 * `verified={profile.is_verified}` to `TierName` (or rendering this directly).
 */
import { BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export type VerifiedTickSize = "xs" | "sm" | "md" | "lg";

const SIZE_PX: Record<VerifiedTickSize, number> = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
};

export function VerifiedTick({
  size = "sm",
  className,
  title = "Verified by ILWIR",
}: {
  size?: VerifiedTickSize;
  className?: string;
  title?: string;
}) {
  const px = SIZE_PX[size];
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      className={cn("inline-flex shrink-0 align-middle text-[#1DA1F2]", className)}
      style={{ width: px, height: px }}
    >
      <BadgeCheck
        className="h-full w-full"
        // Filled blue circle, white check via fill+stroke pairing.
        fill="currentColor"
        stroke="#ffffff"
        strokeWidth={2.5}
      />
    </span>
  );
}
