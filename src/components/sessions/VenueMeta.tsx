
import { cn } from "@/lib/utils";
import { VenueBadgeChip } from "./VenueBadgeChip";
import { VenueSocialProof, type VenueSocial } from "./VenueSocialProof";
import { normalizeVenueMeta } from "@/lib/venue-display";
import type { VenueBadgeKind } from "@/lib/venues-utils";

/**
 * Unified badge + social-proof block for venue rows. Used by SessionCard,
 * SportVenuePicker selected tile, and session details so all three surfaces
 * share the exact same empty-state contract.
 *
 * Missing signals are not evidence that a venue is new or has no activity.
 */
export function VenueMeta({
  venue_badge,
  venue_social,
  sessionId,
  venueId,
  bucket,
  size = "sm",
  showBadge = true,
  showSocial = true,
  className,
  badgeClassName,
  sessionCountLabel,
}: {
  venue_badge?: VenueBadgeKind | unknown;
  venue_social?: VenueSocial | unknown;
  sessionId?: string;
  venueId?: string;
  bucket?: string;
  size?: "sm" | "md";
  showBadge?: boolean;
  showSocial?: boolean;
  fallback?: "placeholder" | "none";
  className?: string;
  badgeClassName?: string;
  sessionCountLabel?: string | undefined;
}) {
  const { badge, social } = normalizeVenueMeta({ venue_badge, venue_social });
  const hasAny = !!badge || !!social;
  if (!hasAny) return null;

  return (
    <span
      className={cn("inline-flex flex-wrap items-center gap-x-2 gap-y-1", className)}
      data-testid="venue-meta"
    >
      {showBadge && badge ? (
        <VenueBadgeChip
          kind={badge}
          sessionId={sessionId}
          venueId={venueId}
          bucket={bucket}
          className={badgeClassName}
        />
      ) : null}
      {showSocial && social ? <VenueSocialProof social={social} size={size} sessionCountLabel={sessionCountLabel} /> : null}
    </span>
  );
}
