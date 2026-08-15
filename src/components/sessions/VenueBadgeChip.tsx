import { useEffect, useRef, type ReactNode } from "react";
import { Flame, Heart, Pin, Star, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { trackVenueBadgeClick, trackVenueBadgeView } from "@/lib/venue-badge-analytics";
import {
  venueBadgeLabel,
  type VenueBadgeKind,
  type VenueActivitySignals,
} from "@/lib/venues-utils";
import { useI18n } from "@/lib/i18n";

export type VenueBadgeSignals = VenueActivitySignals & {
  popularity_score?: number;
  featured?: boolean;
  verified?: boolean;
  source?: "seed" | "host";
};

/** Static skeleton used while session list resolves venue badges. */
export function VenueBadgeChipSkeleton({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-block h-3 w-14 rounded-full bg-white/10 ring-1 ring-white/10",
        className,
      )}
      aria-hidden
    />
  );
}

/**
 * Tiny chip that surfaces a venue's reputation on session cards and venue rows.
 * Pass the kind returned by `classifyVenueBadge(...)` from `venues-utils`.
 *
 * Optional analytics: pass `bucket` (e.g. "nearby" | "mine.upcoming") and
 * `sessionId` so view/click events can be sliced by badge type × bucket.
 * Optional `debug` overlays the raw classifier inputs via the title attr
 * (enable with `?debugVenueBadges=1` upstream).
 */
export function VenueBadgeChip({
  kind,
  className,
  loading,
  bucket,
  sessionId,
  venueId,
  debug,
  signals,
  onClick,
}: {
  kind: VenueBadgeKind;
  className?: string;
  loading?: boolean;
  bucket?: string;
  sessionId?: string;
  venueId?: string;
  debug?: boolean;
  signals?: VenueBadgeSignals;
  onClick?: () => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLSpanElement | null>(null);
  const seen = useRef(false);

  useEffect(() => {
    if (loading || !kind || !ref.current || seen.current) return;
    const el = ref.current;
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && !seen.current) {
            seen.current = true;
            trackVenueBadgeView({ badge: kind, bucket, session_id: sessionId, venue_id: venueId });
            io.disconnect();
          }
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [kind, loading, bucket, sessionId, venueId]);

  if (loading) return <VenueBadgeChipSkeleton className={className} />;
  if (!kind) return null;
  const label = venueBadgeLabel(kind);
  if (!label) return null;

  const styles: Record<Exclude<VenueBadgeKind, null>, { icon: ReactNode; cls: string }> = {
    trending: {
      icon: <Flame className="h-2.5 w-2.5" />,
      cls: "bg-orange-500/15 text-orange-300 ring-orange-400/30",
    },
    popular: {
      icon: <TrendingUp className="h-2.5 w-2.5" />,
      cls: "bg-emerald-core/15 text-emerald-core ring-emerald-core/30",
    },
    featured: {
      icon: <Star className="h-2.5 w-2.5" />,
      cls: "bg-amber-400/15 text-amber-300 ring-amber-300/30",
    },
    community: {
      icon: <Heart className="h-2.5 w-2.5" />,
      cls: "bg-rose-500/15 text-rose-300 ring-rose-400/30",
    },
    host: {
      icon: <Pin className="h-2.5 w-2.5" />,
      cls: "bg-amber-300/10 text-amber-200 ring-amber-300/25",
    },
    verified: {
      icon: <Star className="h-2.5 w-2.5" />,
      cls: "bg-sky-500/15 text-sky-300 ring-sky-400/30",
    },
  };
  const s = styles[kind];

  const debugTitle =
    debug && signals
      ? `badge=${kind}\nrecent=${signals.recent_session_count ?? 0}\nsessions=${signals.session_count ?? 0}\nfavs=${signals.favorite_count ?? 0}\nrepeatHost=${signals.repeat_host_count ?? 0}\npop=${signals.popularity_score ?? 0}\nfeatured=${signals.featured ?? false}\nsource=${signals.source ?? "host"}`
      : undefined;

  return (
    <span
      ref={ref}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={() => {
        if (!onClick) return;
        trackVenueBadgeClick({ badge: kind, bucket, session_id: sessionId, venue_id: venueId });
        onClick();
      }}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ring-1",
        s.cls,
        onClick && "cursor-pointer transition-opacity active:opacity-70",
        debug && "outline outline-1 outline-cyan-400/60",
        className,
      )}
      aria-label={t("sessions.venue.badgeAria", { label })}
      title={debugTitle}
    >
      {s.icon}
      {label}
    </span>
  );
}
