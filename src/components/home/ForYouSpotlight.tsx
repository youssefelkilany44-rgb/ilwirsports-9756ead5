import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Sparkles, ArrowUpRight, MapPin, Clock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMySportPrefs } from "@/lib/sport-prefs.functions";
import { useAuth } from "@/lib/auth";
import { useGeoStore, haversine } from "@/lib/geo";
import type { HomeFeedSession } from "@/lib/home-feed";
import { cn } from "@/lib/utils";

type SessionLike = HomeFeedSession & {
  sport_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  min_skill?: string | null;
};

/**
 * "For You" — personalized spotlight that fills the slot previously held by
 * the motivation card. Picks the upcoming session that best matches the
 * user's favorite sports + preferred distance, with graceful fallbacks.
 */
export function ForYouSpotlight({
  sessions,
  joinedCounts,
  className,
}: {
  sessions: SessionLike[];
  joinedCounts: Record<string, number>;
  className?: string;
}) {
  const { isAuthenticated } = useAuth();
  const fetchPrefs = useServerFn(getMySportPrefs);
  const lat = useGeoStore((s) => s.lat);
  const lng = useGeoStore((s) => s.lng);

  const { data: prefsData } = useQuery({
    queryKey: ["my-sport-prefs"],
    queryFn: () => fetchPrefs({ data: {} as any }),
    enabled: isAuthenticated,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  });

  const prefs = prefsData?.prefs ?? null;
  const favSet = useMemo(
    () => new Set(prefs?.favorite_sport_ids ?? []),
    [prefs?.favorite_sport_ids],
  );
  const radius = prefs?.preferred_distance_km ?? 15;

  const pick = useMemo(() => {
    const now = Date.now();
    const upcoming = sessions.filter(
      (s) => s?.start_at && +new Date(s.start_at) > now,
    );
    if (upcoming.length === 0) return null;

    const scored = upcoming.map((s) => {
      let score = 0;
      let reason: string | null = null;
      if (s.sport_id && favSet.has(s.sport_id)) {
        score += 50;
        reason = "Matches your favorite sport";
      }
      let distanceKm: number | null = null;
      if (lat != null && lng != null && s.lat != null && s.lng != null) {
        distanceKm = haversine(lat, lng, s.lat, s.lng);
        if (distanceKm <= radius) {
          score += Math.max(0, 30 - distanceKm);
          if (!reason) reason = `Within ${Math.round(distanceKm)} km of you`;
        }
      }
      // soonest-first tiebreaker
      score += Math.max(0, 20 - (+new Date(s.start_at) - now) / (3600 * 1000));
      return { s, score, reason, distanceKm };
    });
    scored.sort((a, b) => b.score - a.score);
    const top = scored[0];
    return top;
  }, [sessions, favSet, lat, lng, radius]);

  if (!pick) return null;

  const { s, reason, distanceKm } = pick;
  const startsAt = new Date(s.start_at);
  const timeLabel = startsAt.toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const joined = joinedCounts[s.id] ?? 0;
  const remaining =
    s.capacity && s.capacity > 0 ? Math.max(0, s.capacity - joined) : null;

  const tagline =
    reason ??
    (prefs?.favorite_sport_ids?.length
      ? "Closest to your style right now"
      : "A great way to start your week");

  return (
    <Link
      to="/sessions/$sessionId"
      params={{ sessionId: s.id }}
      className={cn(
        "group relative block overflow-hidden rounded-3xl border border-emerald-core/30 bg-card p-4 shadow-emerald-soft transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:border-emerald-core/60 hover:shadow-emerald-glow",
        className,
      )}
      aria-label={`For you: ${s.title ?? "Recommended session"}`}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-70"
        style={{
          background:
            "radial-gradient(70% 90% at 0% 0%, oklch(0.68 0.16 158 / 0.18), transparent 60%), radial-gradient(60% 90% at 100% 100%, oklch(0.78 0.12 82 / 0.10), transparent 70%)",
        }}
      />
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
          <Sparkles className="h-3 w-3" /> For you
        </span>
        <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-emerald text-primary-foreground shadow-emerald-soft transition-transform group-hover:translate-x-0.5">
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>
      <p className="mt-2 font-display text-[17px] font-bold leading-snug text-pearl line-clamp-2">
        {s.title ?? s.sports?.name ?? "Recommended session"}
      </p>
      <p className="mt-1 text-[11px] text-emerald-glow/90">{tagline}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-mist">
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-graphite/60 px-2 py-0.5">
          <Clock className="h-3 w-3" /> {timeLabel}
        </span>
        {s.venue_name && (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-graphite/60 px-2 py-0.5">
            <MapPin className="h-3 w-3" /> {s.venue_name}
          </span>
        )}
        {distanceKm != null && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-emerald-glow">
            {Math.round(distanceKm)} km away
          </span>
        )}
        {remaining !== null && remaining > 0 && remaining <= 3 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-gold">
            {remaining} spot{remaining === 1 ? "" : "s"} left
          </span>
        )}
      </div>
    </Link>
  );
}
