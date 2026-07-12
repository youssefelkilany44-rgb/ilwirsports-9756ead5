/**
 * VerifiedTick — checkmark badge shown next to a verified user's display
 * name. Single source of truth: this component owns the visual, tooltip,
 * variant (blue = standard ILWIR verified, gold = ILWIR Official support
 * staff), and size scale. Surfaces opt-in by passing `verified` (and
 * optionally `variant`) to `TierName`, or rendering this directly.
 */
import { BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export type VerifiedTickSize = "xs" | "sm" | "md" | "lg";
export type VerifiedTickVariant = "blue" | "gold";

const SIZE_PX: Record<VerifiedTickSize, number> = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
};

const VARIANT_STYLE: Record<VerifiedTickVariant, { color: string; title: string; ring?: string }> =
  {
    blue: {
      color: "#1DA1F2",
      title: "Verified by ILWIR",
    },
    gold: {
      color: "#EFB23E",
      title: "ILWIR Official",
      ring: "drop-shadow(0 0 2px rgba(239,178,62,0.55))",
    },
  };

export function VerifiedTick({
  size = "sm",
  variant = "blue",
  className,
  title,
}: {
  size?: VerifiedTickSize;
  variant?: VerifiedTickVariant;
  className?: string;
  title?: string;
}) {
  const px = SIZE_PX[size];
  const v = VARIANT_STYLE[variant];
  const label = title ?? v.title;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn("inline-flex shrink-0 align-middle", className)}
      style={{ width: px, height: px, color: v.color, filter: v.ring }}
    >
      <BadgeCheck
        className="h-full w-full"
        fill="currentColor"
        stroke="#ffffff"
        strokeWidth={2.5}
      />
    </span>
  );
}

/**
 * Derive the correct tick variant from a profile-shaped object. Gold is
 * reserved for ILWIR Official accounts (admins / support staff); everyone
 * else with `is_verified=true` gets the blue tick.
 *
 * Returns `null` when no tick should render.
 */
export function getVerifiedVariant(
  p:
    | {
        is_verified?: boolean | null;
        is_admin?: boolean | null;
        is_official?: boolean | null;
        role?: string | null;
      }
    | null
    | undefined,
): VerifiedTickVariant | null {
  if (!p) return null;
  const official = !!p.is_official || !!p.is_admin || p.role === "admin" || p.role === "support";
  if (official) return "gold";
  if (p.is_verified) return "blue";
  return null;
}
