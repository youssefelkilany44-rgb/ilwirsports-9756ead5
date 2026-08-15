
import { cn } from "@/lib/utils";
import { VenueBadgeChip } from "./VenueBadgeChip";
import { VenueSocialProof, type VenueSocial } from "./VenueSocialProof";
import { normalizeVenueMeta } from "@/lib/venue-display";
import type { VenueBadgeKind } from "@/lib/venues-utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

/**
 * Unified badge + social-proof block for venue rows. Used by SessionCard,
 * SportVenuePicker selected tile, and session details so all three surfaces
 * share the exact same empty-state contract.
 *
 * When no signal is present we render a subtle "New venue" placeholder
 * (skippable via `fallback="none"`) so layouts stay stable.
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
  fallback = "placeholder",
  className,
  badgeClassName,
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
}) {
  const { badge, social } = normalizeVenueMeta({ venue_badge, venue_social });
  const { t } = useI18n();

  const hasAny = !!badge || !!social;
  if (!hasAny && fallback === "none") return null;

  const textCls = size === "md" ? "text-[11px]" : "text-[10px]";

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
      {showSocial && social ? <VenueSocialProof social={social} size={size} /> : null}
      {!hasAny && fallback === "placeholder" ? (
        <span
          className={cn("inline-flex items-center gap-1 text-muted-foreground/80", textCls)}
          aria-label={t("sessions.venue.noActivity")}
          data-testid="venue-meta-empty"
        >
          <DiamondIcon className="h-2.5 w-2.5 text-amber-300/70" />
          {t("sessions.venue.new")}
        </span>
      ) : null}
    </span>
  );
}
