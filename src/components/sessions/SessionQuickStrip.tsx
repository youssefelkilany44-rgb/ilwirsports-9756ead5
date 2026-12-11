/**
 * SessionQuickStrip — the one-row glance strip above matchday info.
 *
 * A wrapping prayer-and-arrival card (never horizontal-scroll-only): verified prayer, kickoff countdown,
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
import { useI18n } from "@/lib/i18n";
import { useServerFn } from "@tanstack/react-start";
import { CloudSun, Clock, Leaf, MapPin, MoonStar, Navigation } from "lucide-react";
import { getVenuePrayerContext } from "@/lib/rsvp.functions";
import {
  getNearestMosque,
  NEAREST_MOSQUE_RADIUS_M,
  type NearestMosqueHit,
  type NearestMosqueResult,
} from "@/lib/nearest-mosque.functions";
import { buildVenueDirectionsUrl } from "@/lib/venue-directions";
import { formatMinutesGap, to12h } from "@/lib/prayer-next";
import { RotatingSessionDua } from "@/components/sessions/RotatingSessionDua";
import { isValidCoord } from "@/lib/qibla";
import { countdownLabel, estimatedWalkMinutes } from "@/lib/session-quick-strip";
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
  /** "panel" (default) = the prayer & arrival card; "hero" = compact line in the session header. */
  variant?: "panel" | "hero";
  /** Show the ikhlas line in the panel (off when the hero already shows it). */
  showLine?: boolean;
};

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
  variant = "panel",
  showLine = true,
}: SessionQuickStripProps) {
  const { t } = useI18n();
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
  // The canonical display prayer belongs to the SESSION window, not the
  // visitor's current day. The server keeps RSVP reminder selection separate.
  const displayPrayer = accessVerified ? context?.display_prayer : null;
  const legacyName =
    accessVerified && context?.before_kickoff === true && context?.prayer
      ? context.label || context.prayer.charAt(0).toUpperCase() + context.prayer.slice(1)
      : null;
  const prayerName = displayPrayer?.label ?? legacyName;
  const prayerTime = prayerName ? to12h(displayPrayer?.time ?? context?.time ?? null) : null;
  const relation = displayPrayer?.relation ?? (legacyName ? "before" : null);
  const prayerHeading =
    relation === "during"
      ? t("sd.strip.prayerDuring")
      : relation === "after"
        ? t("sd.strip.prayerAfter")
        : t("sd.strip.prayerBefore");
  const minutesGap = displayPrayer?.minutes_gap ?? context?.minutes_before_kickoff;
  const prayerGap =
    prayerName && typeof minutesGap === "number" && Number.isFinite(minutesGap) && minutesGap >= 0
      ? `${formatMinutesGap(minutesGap)} ${relation === "during" ? t("sd.strip.gap.afterKickoff") : relation === "after" ? t("sd.strip.gap.afterSession") : t("sd.strip.gap.beforeKickoff")}`
      : null;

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
  const { data: mosque, isPending: mosquePending, isError: mosqueError } = useQuery({
    queryKey: ["venue-nearest-mosque", sessionId, viewerId ?? "guest", lat, lng],
    enabled: hasCoords && accessVerified && !isPastSession,
    queryFn: () => fetchMosque({ data: { lat: lat as number, lng: lng as number, radius_m: NEAREST_MOSQUE_RADIUS_M } }),
    // A failed Overpass lookup must clear quickly (server miss TTL: 60s).
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: 0,
  });
  const mosqueHit = accessVerified && isNamedMosque(mosque) ? mosque : null;
  // Silence is not an answer. When the lookup ran and found nothing, or could not
  // run at all, the card said nothing about a surau and a player read that as
  // "there is one nearby". Name the miss instead of dropping the row.
  const mosqueMissReason: "none" | "unavailable" | null =
    accessVerified && !mosquePending && mosque && mosque.found === false
      ? mosque.reason === "unavailable"
        ? "unavailable"
        : "none"
      : accessVerified && !mosquePending && mosqueError
        ? "unavailable"
        : null;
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

  const venueTz = accessVerified && typeof context?.tz === "string" ? context.tz : null;
  // Prayer times are venue-local. Flag it only after mount (browser zone is
  // unknown during SSR, so the first paint must not depend on it).
  const showVenueTimeNote =
    mounted && !!venueTz && Intl.DateTimeFormat().resolvedOptions().timeZone !== venueTz;
  const navLabel = venueName ? t("sd.strip.directionsTo", { venue: venueName }) : t("sd.strip.directions");

  if (variant === "hero") {
    if (!showPrayer && !showDirections) return null;
    return (
      <div
        className="mt-4 flex flex-col gap-3 rounded-2xl border border-gold/20 bg-background/40 p-3 sm:flex-row sm:items-center sm:justify-between"
        data-session-hero-prayer
      >
        <div className="min-w-0">
          {showPrayer && (
            <p
              className="flex flex-wrap items-center gap-x-1.5 text-sm text-pearl"
              data-testid="hero-prayer"
            >
              <MoonStar className="h-4 w-4 shrink-0 text-gold" aria-hidden />
              <span className="text-mist">{prayerHeading}</span>
              <span className="font-semibold">{prayerName}</span>
              {prayerTime ? <span className="font-semibold text-gold">{prayerTime}</span> : null}
              {showVenueTimeNote ? (
                <span className="text-[11px] text-mist">(venue time)</span>
              ) : null}
              {prayerGap ? <span className="text-[11px] text-mist">· {prayerGap}</span> : null}
            </p>
          )}
          <div className="mt-2" data-testid="hero-ikhlas-line">
            <RotatingSessionDua compact />
          </div>
        </div>
        {showDirections && (
          <a
            href={directions as string}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${navLabel} in Google Maps (opens in new tab)`}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-emerald-core px-4 text-sm font-bold text-primary-foreground transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:w-auto"
            data-testid="hero-navigate"
          >
            <Navigation className="h-4 w-4" aria-hidden />
            {t("sk.dir")}
          </a>
        )}
      </div>
    );
  }

  const hasConditions = showWeather || showRain || showAqi;
  const ITEM = "min-w-0 rounded-2xl border border-border bg-background/40 px-3 py-2.5";
  const LABEL = "text-[10px] font-bold uppercase tracking-[0.18em] text-mist";

  return (
    <section aria-label="Prayer and arrival" className="mt-4 px-5" data-session-quick-strip>
      <div
        role="group"
        aria-label="Prayer and arrival details"
        className="rounded-3xl border border-border bg-card/70 p-4 shadow-elegant"
        data-quick-strip-panel
      >
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
          {t("hk.prayerArrival")}
        </p>

        {(showPrayer || showCountdown || hasConditions) && (
          <dl className="mt-3 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
            {showPrayer && (
              <div className={ITEM}>
                <dt className={LABEL}>{prayerHeading}</dt>
                <dd
                  className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-pearl"
                  data-testid="quick-strip-prayer"
                >
                  <MoonStar className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
                  <span className="font-semibold">{prayerName}</span>
                  {prayerTime ? (
                    <span className="font-semibold text-gold">{prayerTime}</span>
                  ) : null}
                  {showVenueTimeNote ? (
                    <span className="text-[11px] text-mist">venue time</span>
                  ) : null}
                  {prayerGap ? (
                    <span className="basis-full text-[11px] text-mist">{prayerGap}</span>
                  ) : null}
                </dd>
              </div>
            )}

            {showCountdown && (
              <div className={ITEM}>
                <dt className={LABEL}>{t("hk.kickoff")}</dt>
                <dd
                  className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-pearl"
                  data-testid="quick-strip-countdown"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-glow" aria-hidden />
                  <span>{countdown}</span>
                </dd>
              </div>
            )}

            {hasConditions && (
              <div className={`${ITEM} min-[360px]:col-span-2`}>
                <dt className={LABEL}>Conditions at kickoff</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-pearl">
                  {showWeather && (
                    <span
                      className="inline-flex items-center gap-1.5"
                      data-testid="quick-strip-weather"
                    >
                      <CloudSun className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
                      {typeof temperature === "number" && Number.isFinite(temperature)
                        ? `${Math.round(temperature)}°C`
                        : null}
                      {weather?.condition && weather.condition !== "—" ? (
                        <span>{weather.condition}</span>
                      ) : null}
                    </span>
                  )}
                  {showRain && (
                    <span data-testid="quick-strip-rain">Rain {Math.round(rain!)}%</span>
                  )}
                  {showAqi && (
                    <span
                      className="inline-flex items-center gap-1.5"
                      data-testid="quick-strip-aqi"
                    >
                      <Leaf className="h-3.5 w-3.5 shrink-0 text-emerald-glow" aria-hidden />
                      US AQI {Math.round(usAqi!)} · {aqiLabel(usAqi!)}
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        )}

        {mosqueHit && mosqueDirections && (
          <a
            href={mosqueDirections}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Walking directions to ${mosqueHit.name}${mosqueWalk != null ? `, approximately ${mosqueWalk} minutes at straight-line distance` : ""} (opens in new tab)`}
            title="Walking time is estimated from straight-line distance; actual route may take longer."
            className="mt-2 flex min-h-11 items-center gap-2 rounded-2xl border border-emerald-core/25 bg-background/40 px-3 py-2 text-[13px] text-pearl"
            data-testid="quick-strip-mosque"
          >
            <MapPin className="h-4 w-4 shrink-0 text-emerald-glow" aria-hidden />
            <span className="min-w-0 flex-1 break-words font-semibold">{mosqueHit.name}</span>
            {mosqueWalk != null ? (
              <span className="shrink-0 text-[12px] text-mist">≈{mosqueWalk} min walk</span>
            ) : null}
          </a>
        )}

        {mosqueMissReason && (
          <p
            className="mt-2 flex min-h-11 items-center gap-2 rounded-2xl border border-border bg-background/40 px-3 py-2 text-[13px] text-mist"
            data-testid="quick-strip-mosque-none"
          >
            <MapPin className="h-4 w-4 shrink-0 text-mist" aria-hidden />
            <span className="min-w-0 flex-1 break-words">
              {mosqueMissReason === "unavailable"
                ? t("sd.strip.surauUnavailable")
                : t("sd.strip.surauNone", { km: NEAREST_MOSQUE_RADIUS_M / 1000 })}
            </span>
          </p>
        )}

        {showDirections && (
          <a
            href={directions as string}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${navLabel} in Google Maps (opens in new tab)`}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-core px-4 text-sm font-bold text-primary-foreground transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            data-testid="quick-strip-navigate"
          >
            <Navigation className="h-4 w-4" aria-hidden />
            {t("sk.dir")}
          </a>
        )}

        {showLine && (
          <div className="mt-3 text-center">
            <RotatingSessionDua />
          </div>
        )}
      </div>
    </section>
  );
}
