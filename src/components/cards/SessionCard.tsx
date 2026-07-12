import * as React from "react";
import { Link } from "@tanstack/react-router";
import { MapPin, Users, Clock, Flame, BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { VenueMeta } from "@/components/sessions/VenueMeta";
import { GoldenBadge } from "@/components/sessions/GoldenBadge";
import type { VenueSocial } from "@/components/sessions/VenueSocialProof";
import type { VenueBadgeKind } from "@/lib/venues-utils";
import { formatSessionLocation } from "@/lib/venue-display";

type Session = {
  id: string;
  title: string;
  sport: string;
  venue: string;
  venue_address?: string | null;
  city?: string | null;
  distanceKm: number;
  starts: string;
  price: number;
  spots: { taken: number; total: number };
  skill: string;
  live?: boolean;
  image: string;
  venue_badge?: VenueBadgeKind;
  venue_social?: VenueSocial;
  venue_id?: string;
  is_golden?: boolean;
  is_validated_session?: boolean | null;
  validated_attendance_count?: number | null;
};

function SessionCardImpl({ s, compact = false }: { s: Session; compact?: boolean }) {
  const pct = (s.spots.taken / s.spots.total) * 100;
  const location = formatSessionLocation({
    venue_address: s.venue_address ?? s.venue,
    venue_name: s.venue,
    city: s.city,
  });
  return (
    <Link
      to="/sessions"
      search={{ highlight: s.id }}
      data-golden={s.is_golden ? "true" : undefined}
      aria-label={s.is_golden ? `${s.title} — Golden Session` : undefined}
      className={cn(
        "group relative block overflow-hidden rounded-3xl border border-border bg-card shadow-elegant transition hover:border-emerald-core/40",
        s.is_golden &&
          "border-gold/60 shadow-[0_0_0_1px_color-mix(in_oklab,var(--gold)_45%,transparent),0_20px_60px_-20px_color-mix(in_oklab,var(--gold)_35%,transparent)] hover:border-gold/80",
        compact ? "min-w-[280px]" : "w-full",
      )}
    >
      <div className="relative h-36 w-full overflow-hidden">
        <img
          src={s.image}
          alt=""
          className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/40 to-transparent" />
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span className="rounded-full bg-background/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-pearl backdrop-blur">
            {s.sport}
          </span>
          {s.is_golden && <GoldenBadge showTooltip />}
          {s.is_validated_session && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-glow"
              title="Validated · a real player scanned in"
              aria-label="Validated session"
            >
              <BadgeCheck className="h-3 w-3" /> Validated
            </span>
          )}
          {s.live && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-core/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-glow">
              <span className="relative inline-block h-1.5 w-1.5">
                <span className="absolute inset-0 rounded-full bg-emerald-glow" />
                <span className="absolute inset-0 rounded-full bg-emerald-glow animate-ping" />
              </span>
              Live near you
            </span>
          )}
        </div>
        <div className="absolute right-3 top-3 rounded-full bg-background/70 px-2.5 py-1 text-[11px] font-medium text-pearl backdrop-blur">
          {s.price === 0 ? "Free" : `$${s.price}`}
        </div>
      </div>

      <div className="space-y-3 p-4">
        <h3 className="font-display text-[15px] font-bold leading-tight text-pearl">{s.title}</h3>
        <div className="grid grid-cols-2 gap-y-1.5 text-[11px] text-mist">
          <span
            className="flex min-w-0 items-start gap-1.5 min-h-[1.25rem]"
            title={location.title}
            aria-label={location.ariaLabel}
          >
            <MapPin className="mt-[2px] h-3 w-3 shrink-0 text-emerald-core" />
            <span
              className={cn(
                "min-w-0 line-clamp-2 break-words",
                location.hasLocation ? "" : "italic text-mist/70",
              )}
            >
              {location.primary}
              {location.secondary ? (
                <span className="text-mist/70"> · {location.secondary}</span>
              ) : null}
            </span>
            <VenueMeta
              venue_badge={s.venue_badge}
              venue_social={undefined}
              sessionId={s.id}
              venueId={s.venue_id}
              bucket="session-card"
              showSocial={false}
              fallback="none"
              className="ml-1 shrink-0"
            />
          </span>
          <span className="flex items-center gap-1.5">
            <Clock className="h-3 w-3 text-emerald-core" />
            {s.starts}
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="h-3 w-3 text-emerald-core" />
            Active roster · {s.spots.taken}/{s.spots.total}
          </span>
          <span className="flex items-center gap-1.5">
            <Flame className="h-3 w-3 text-gold" />
            {s.skill}
          </span>
        </div>
        <VenueMeta
          venue_badge={undefined}
          venue_social={s.venue_social}
          sessionId={s.id}
          venueId={s.venue_id}
          bucket="session-card"
          showBadge={false}
          fallback="placeholder"
        />

        <div className="space-y-1">
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-gradient-emerald transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-mist">
            <Link
              to="/sessions/map"
              search={{ focus: s.id }}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-full px-1 py-0.5 text-mist transition hover:text-emerald-glow"
              aria-label={`Show ${s.title} on the discovery map`}
            >
              <MapPin className="h-3 w-3" />
              {s.distanceKm} km away
            </Link>
            <span className="font-semibold text-emerald-glow">Quick join →</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export const SessionCard = React.memo(SessionCardImpl);
