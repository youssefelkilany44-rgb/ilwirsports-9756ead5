/**
 * SessionQuickStrip — the one-row glance strip above matchday info.
 *
 * 56 px tall and horizontally scrollable: verified prayer, kickoff countdown,
 * kickoff weather / US AQI, and the nearest named mosque with walking directions.
 * Reuses the weather card's React Query keys and the existing prayer / mosque
 * server functions; it introduces no new endpoint or persistent storage.
 *
 * Honesty rules:
 *  - no prayer / mosque chip without verified session access;
 *  - no weather / navigation without valid coordinates and actual results;
 *  - walking time is explicitly a straight-line estimate, not a routed ETA.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CloudSun, Clock, Leaf, MapPin, MoonStar, Navigation } from "lucide-react";
import { getVenuePrayerContext } from "@/lib/rsvp.functions";
import {
  getNearestMosque,
  type NearestMosqueHit,
  type NearestMosqueResult,
} from "@/lib/nearest-mosque.functions";
import { buildVenueDirectionsUrl } from "@/lib/venue-directions";
import { to12h } from "@/lib/prayer-next";
import { isValidCoord } from "@/lib/qibla";
import { QUICK_STRIP_LINE, countdownLabel, estimatedWalkMinutes } from "@/lib/session-quick-strip";
import { aqiLabel, fetchVenueAirQuality, fetchVenueForecast } from "@/lib/weather";

export type SessionQuickStripProps = {
  sessionId: string;
  startAt: string | null | undefined;
  lat: number | null | undefined;
  lng: number | null | undefined;
  venueName: string | null | undefined;
  viewerId?: string | null;
  venueType?: string | null;
  isPastSession: boolean;
};

const CHIP =
  "inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[11px] font-medium text-pearl";

function isNamedMosque(value: NearestMosqueResult | null | undefined): value is NearestMosqueHit {
  return value?.found === true && isValidCoord(value.lat, value.lng);
}

export function SessionQuickStrip({
  sessionId,
  startAt,
  lat,
  lng,
  venueName,
  viewerId,
  venueType,
  isPastSession,
}: SessionQuickStripProps) {
  const fetchContext = useServerFn(getVenuePrayerContext);
  const fetchMosque = useServerFn(getNearestMosque);
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(0);

  // The countdown is the only clock-dependent part; it starts after mount so
  // server and client markup cannot disagree on the first paint.
  useEffect(() => {
    setMounted(true);
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const { data: context } = useQuery({
    queryKey: ["venue-prayer-context", sessionId, viewerId ?? "guest"],
    // Permission is checked inside the server function. Revalidate on mount
    // so a previously cached private venue never survives an access change.
    staleTime: 0,
    gcTime: 0,
    retry: 1,
    queryFn: async () => {
      try {
        return await fetchContext({ data: { session_id: sessionId } });
      } catch {
        // A failed read simply omits the prayer chip — never a guessed prayer.
        return null;
      }
    },
  });

  const hasCoords = isValidCoord(lat, lng);
  const directions = hasCoords
    ? buildVenueDirectionsUrl({
        latitude: lat as number,
        longitude: lng as number,
        venueName: venueName ?? undefined,
      })
    : null;

  const accessVerified = context?.access_verified === true;
  const prayerName = accessVerified && context?.prayer ? context.prayer : null;
  const prayerTime = prayerName ? to12h(context?.time ?? null) : null;

  const canFetchForecast = hasCoords && !!startAt && !isPastSession;
  const { data: weather } = useQuery({
    queryKey: ["venue-weather", lat?.toFixed(2), lng?.toFixed(2), startAt?.slice(0, 13)],
    enabled: canFetchForecast && venueType !== "indoor",
    queryFn: ({ signal }) => fetchVenueForecast({ lat: lat!, lng: lng!, at: startAt!, signal }),
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
  });
  const { data: air } = useQuery({
    queryKey: ["venue-aqi", lat?.toFixed(2), lng?.toFixed(2), startAt?.slice(0, 13)],
    enabled: canFetchForecast,
    queryFn: ({ signal }) => fetchVenueAirQuality({ lat: lat!, lng: lng!, at: startAt!, signal }),
    staleTime: 30 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    retry: 1,
  });
  const { data: mosque } = useQuery({
    queryKey: ["venue-nearest-mosque", sessionId, viewerId ?? "guest", lat, lng],
    enabled: hasCoords && accessVerified && !isPastSession,
    queryFn: () => fetchMosque({ data: { lat: lat!, lng: lng! } }),
    // A failed Overpass lookup must clear quickly (server miss TTL: 60s).
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: 0,
  });
  const mosqueHit = accessVerified && isNamedMosque(mosque) ? mosque : null;
  const mosqueDirections = mosqueHit
    ? buildVenueDirectionsUrl({
        latitude: mosqueHit.lat,
        longitude: mosqueHit.lng,
        venueName: mosqueHit.name,
        travelMode: "walking",
      })
    : null;
  const mosqueWalk = mosqueHit ? estimatedWalkMinutes(mosqueHit.distance_m) : null;
  const temperature = weather?.tempC;
  const rain = weather?.precipitationProb;
  const usAqi = air?.usAqi;
  const showWeather =
    canFetchForecast &&
    venueType !== "indoor" &&
    !!weather &&
    (Number.isFinite(temperature) || !!(weather.condition && weather.condition !== "—"));
  const showRain =
    canFetchForecast && venueType !== "indoor" && typeof rain === "number" && Number.isFinite(rain);
  const showAqi = canFetchForecast && typeof usAqi === "number" && Number.isFinite(usAqi);

  const startMs = startAt ? Date.parse(startAt) : Number.NaN;
  const minutesUntil =
    mounted && !isPastSession && Number.isFinite(startMs)
      ? Math.round((startMs - now) / 60_000)
      : null;
  const countdown = countdownLabel(minutesUntil);

  const showPrayer = !!prayerName;
  const showCountdown = !!countdown;
  const showDirections = !!directions;
  if (
    !showPrayer &&
    !showCountdown &&
    !showDirections &&
    !showWeather &&
    !showRain &&
    !showAqi &&
    !mosqueDirections
  )
    return null;

  return (
    <section aria-label="Session quick facts" className="mt-4 px-5" data-session-quick-strip>
      <div
        role="group"
        tabIndex={0}
        className="flex h-14 snap-x snap-mandatory items-center gap-2 overflow-x-auto rounded-2xl border border-border bg-card/60 px-3 shadow-elegant [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow [&::-webkit-scrollbar]:hidden"
      >
        {showPrayer && (
          <span className={CHIP} data-testid="quick-strip-prayer">
            <MoonStar className="h-3 w-3 text-gold" aria-hidden />
            <span className="font-semibold">{prayerName}</span>
            {prayerTime ? <span className="text-mist">{prayerTime}</span> : null}
          </span>
        )}

        {showCountdown && (
          <span className={CHIP} data-testid="quick-strip-countdown">
            <Clock className="h-3 w-3 text-emerald-glow" aria-hidden />
            <span>{countdown}</span>
          </span>
        )}

        {showWeather && (
          <span className={CHIP} data-testid="quick-strip-weather">
            <CloudSun className="h-3 w-3 text-gold" aria-hidden />
            {typeof temperature === "number" && Number.isFinite(temperature)
              ? `${Math.round(temperature)}°C`
              : null}
            {weather?.condition && weather.condition !== "—" ? (
              <span>{weather.condition}</span>
            ) : null}
          </span>
        )}

        {showRain && (
          <span className={CHIP} data-testid="quick-strip-rain">
            Rain {Math.round(rain!)}%
          </span>
        )}

        {showAqi && (
          <span className={CHIP} data-testid="quick-strip-aqi">
            <Leaf className="h-3 w-3 text-emerald-glow" aria-hidden />
            US AQI {Math.round(usAqi!)} · {aqiLabel(usAqi!)}
          </span>
        )}

        {mosqueHit && mosqueDirections && (
          <a
            href={mosqueDirections}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Walking directions to ${mosqueHit.name}${mosqueWalk != null ? `, approximately ${mosqueWalk} minutes at straight-line distance` : ""} (opens in new tab)`}
            title="Walking time is estimated from straight-line distance; actual route may take longer."
            className={`${CHIP} min-h-11 border-emerald-core/25`}
            data-testid="quick-strip-mosque"
          >
            <MapPin className="h-3 w-3 text-emerald-glow" aria-hidden />
            <span className="max-w-28 truncate">{mosqueHit.name}</span>
            {mosqueWalk != null ? <span>≈{mosqueWalk} min walk</span> : null}
            <span className="font-semibold text-gold">· Navigate</span>
          </a>
        )}

        {showDirections && (
          <a
            href={directions as string}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={venueName ? `Navigate to ${venueName}` : "Navigate to the venue"}
            className={`${CHIP} min-h-11 border-gold/30 text-gold`}
            data-testid="quick-strip-navigate"
          >
            <Navigation className="h-3 w-3" aria-hidden />
            Navigate
          </a>
        )}

        <span className={`${CHIP} border-transparent bg-transparent text-mist`}>
          {QUICK_STRIP_LINE}
        </span>
      </div>
    </section>
  );
}
