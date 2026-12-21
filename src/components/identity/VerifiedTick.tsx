/**
 * VerifiedTick — checkmark badge shown next to a verified user's display
 * name. Single source of truth: this component owns the visual, tooltip,
 * variant (blue = standard ILWIR verified, gold = ILWIR Official support
 * staff), and size scale. Surfaces opt-in by passing `verified` (and
 * optionally `variant`) to `TierName`, or rendering this directly.
 */
import { BadgeCheck, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

export type VerifiedTickSize = "xs" | "sm" | "md" | "lg";
export type VerifiedTickVariant = "blue" | "gold" | "attendance";

const SIZE_PX: Record<VerifiedTickSize, number> = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
};

const VARIANT_STYLE: Record<VerifiedTickVariant, { color: string; title: string; ring?: string }> =
  {
    blue: {
      color: "var(--emerald-core)",
      title: "Verified by ILWIR",
    },
    gold: {
      color: "#EFB23E",
      title: "ILWIR Official",
      ring: "drop-shadow(0 0 2px rgba(239,178,62,0.55))",
    },
    // Attendance, not identity. `profiles.verified_trigger = 'qr_checkin'` is set by a self
    // check-in, which proves somebody turned up once - it does not verify who they are. It
    // renders as an outlined pin in emerald: a different shape AND a different colour from the
    // tick, so the two can never be mistaken for each other at a glance, and the tooltip says
    // what it actually means.
    attendance: {
      color: "#10B981",
      title: "Checked in to a session (attendance, not identity)",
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
      {variant === "attendance" ? (
        <MapPin className="h-full w-full" fill="none" stroke="currentColor" strokeWidth={2.5} />
      ) : (
        <BadgeCheck
          className="h-full w-full"
          fill="currentColor"
          stroke="#ffffff"
          strokeWidth={2.5}
        />
      )}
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
  // An official who has also checked in stays gold: their identity is the stronger claim.
  if (official) return "gold";
  if (!p.is_verified) return null;
  // A self check-in sets is_verified with verified_trigger 'qr_checkin'. That is attendance,
  // and it must not read as identity verification.
  if ((p as { verified_trigger?: string | null }).verified_trigger === "qr_checkin") {
    return "attendance";
  }
  return "blue";
}
