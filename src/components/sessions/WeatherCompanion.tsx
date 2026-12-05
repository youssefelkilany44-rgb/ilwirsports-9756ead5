/**
 * WeatherCompanion — a calm, premium weather card shown on session detail.
 *
 * Indoor variant: emerald reassurance card. Air cell is still rendered as an
 *   informational chip below (no advisory line — indoor athletes are sheltered).
 * Outdoor variant: 5-cell snapshot (temp / rain / wind / UV / air) + athlete-tone
 *   guidance. Air is reported on ONE scale — US AQI — with a breathing ring,
 *   one category word and one sentence. There is no EU/US toggle.
 *
 * AQI caching is long-lived (2h staleTime, 6h gcTime) — air quality changes
 * slowly relative to a session window.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PerkGate } from "@/components/feature/PerkGate";
import { isValidIanaTimezone } from "@/lib/timezone";
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Home,
  Leaf,
  RefreshCw,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import {
  type AqiBand,
  type VenueAirQuality,
  aqiAccent,
  aqiLabel,
  aqiRingFraction,
  fetchVenueAirQuality,
  fetchVenueForecast,
  getAirQualityCopy,
  getWeatherCopy,
  rainWord,
  toneAccent,
  uvWord,
} from "@/lib/weather";
import { defaultUnitForLocale, formatTemp, formatWind, type UnitSystem } from "@/lib/weather-units";
import { outsideForecastHorizon, forecastPendingCopy, VENUE_AIR_HORIZON_DAYS, VENUE_WEATHER_HORIZON_DAYS } from "@/lib/weather-forecast-horizon";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Unit preference persists for the session (FR-076); defaults from locale. */
const UNIT_PREF_KEY = "ilwir.weather.unit";

function readUnitPref(locale: string): UnitSystem {
  try {
    const saved = localStorage.getItem(UNIT_PREF_KEY);
    if (saved === "metric" || saved === "imperial") return saved;
  } catch {
    /* storage unavailable — locale default still applies */
  }
  return defaultUnitForLocale(locale);
}

function formatSourceTime(value: string | number | undefined, timezone?: string | null): string {
  if (value == null) return "time unavailable";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "time unavailable";
  // A provider-supplied zone we cannot format is untrustworthy. Printing the
  // exact instant is truthful; re-using the invalid zone in the fallback (as
  // this used to) threw a second RangeError and blanked the whole card.
  if (timezone && !isValidIanaTimezone(timezone)) return date.toISOString();
  const options: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "short",
    ...(timezone ? { timeZone: timezone } : {}),
  };
  try {
    return new Intl.DateTimeFormat(undefined, options).format(date);
  } catch {
    return date.toISOString();
  }
}

function formatHour(value: string, timezone?: string | null): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const zone = isValidIanaTimezone(timezone) ? timezone : null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      ...(zone ? { timeZone: zone } : {}),
    }).format(date);
  } catch {
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
}

type Props = {
  venueType: "indoor" | "outdoor" | string | null | undefined;
  lat: number | null | undefined;
  lng: number | null | undefined;
  startAt: string | null | undefined;
  isRamadan?: boolean;
  /** 030 T020: inside VenuePrayerSurface the parent owns the single Retry. */
  embedded?: boolean;
};

/* AQI query is shared across indoor + outdoor variants. */
function useVenueAirQuality(
  lat: number | null | undefined,
  lng: number | null | undefined,
  startAt: string | null | undefined,
) {
  return useQuery({
    enabled: lat != null && lng != null && !!startAt &&
      !outsideForecastHorizon(startAt, VENUE_AIR_HORIZON_DAYS),
    queryKey: ["venue-aqi", lat?.toFixed(2), lng?.toFixed(2), startAt?.slice(0, 13)],
    queryFn: ({ signal }) => fetchVenueAirQuality({ lat: lat!, lng: lng!, at: startAt!, signal }),
    // 30 min matches the design TTL table. `data` is retained across a failed
    // refetch, so a provider blip keeps the last good reading on screen
    // (stale-if-error) instead of replacing it with an error card.
    staleTime: 30 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    retry: 1,
  });
}

export function WeatherCompanion({ venueType, lat, lng, startAt, isRamadan = false, embedded = false }: Props) {
  const isIndoor = venueType === "indoor";

  if (isIndoor) {
    return <IndoorWeather lat={lat} lng={lng} startAt={startAt} embedded={embedded} />;
  }

  if (venueType !== "outdoor" || lat == null || lng == null || !startAt) {
    return null;
  }

  return <OutdoorWeather lat={lat} lng={lng} startAt={startAt} isRamadan={isRamadan} embedded={embedded} />;
}

function IndoorWeather({
  lat,
  lng,
  startAt,
  embedded,
}: {
  lat: number | null | undefined;
  lng: number | null | undefined;
  startAt: string | null | undefined;
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const { data: air, isLoading, isFetching, refetch } = useVenueAirQuality(lat, lng, startAt);
  const { data: arrivalWeather } = useQuery({
    queryKey: ["venue-weather", lat?.toFixed(2), lng?.toFixed(2), startAt?.slice(0, 13)],
    enabled: lat != null && lng != null && !!startAt &&
      !outsideForecastHorizon(startAt, VENUE_WEATHER_HORIZON_DAYS),
    queryFn: ({ signal }) => fetchVenueForecast({ lat: lat!, lng: lng!, at: startAt!, signal }),
    staleTime: 15 * 60 * 1000,
    retry: 1,
  });
  const showAir = lat != null && lng != null && !!startAt;

  return (
    <div className="mt-4 space-y-2">
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-core/25 bg-emerald-core/[0.06] p-3.5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
          <Home className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-glow">
            {t("sd.weather.indoor")}
          </p>
          <p className="mt-0.5 text-sm leading-snug text-pearl">
            {t("sd.weather.indoorNote")}
          </p>
          <div className="mt-3 rounded-xl border border-sky-300/25 bg-[#10252b] p-3" data-testid="indoor-travel-forecast">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200">
              Travel weather · near kickoff
            </p>
            <p className="mt-1 text-xs font-medium leading-relaxed text-pearl" data-testid="indoor-arrival-weather">
              {arrivalWeather?.precipitationProb == null
                ? outsideForecastHorizon(startAt, VENUE_WEATHER_HORIZON_DAYS)
                  ? "Travel weather will appear closer to kickoff. Indoor air is not measured here."
                  : "Arrival rain forecast unavailable. Check local travel conditions before leaving. Indoor air is not measured here."
                : `Forecast rain chance at arrival: ${Math.round(arrivalWeather.precipitationProb)}%. ${rainWord(arrivalWeather.precipitationProb)} rain during the journey; allow extra travel time if needed. Indoor air is not measured here.`}
            </p>
            {arrivalWeather?.forecastFor && (
              <p className="mt-1 text-[10px] text-sky-100/80">
                Forecast for {formatSourceTime(arrivalWeather.forecastFor, arrivalWeather.timezone)} · model estimate
              </p>
            )}
          </div>
        </div>
      </div>

      {showAir ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/30 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Leaf className="h-3.5 w-3.5 text-mist shrink-0" />
            <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-mist">
              {t("sd.weather.outdoorJourney")}
            </span>
            <AirReadout air={air ?? null} isLoading={isLoading} compact />
          </div>
        </div>
      ) : null}
      {showAir && air ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card/20 px-3.5 py-2.5">
          <p className="min-w-0 text-[10px] leading-relaxed text-mist">
            {air
              ? `Open-Meteo CAMS forecast for ${formatSourceTime(air.forecastFor, air.timezone)} · retrieved ${formatSourceTime(air.fetchedAt, air.timezone)}. Model forecast, not a local monitor.`
              : isLoading
                ? "Loading outdoor air-quality forecast…"
                : "Outdoor air-quality forecast unavailable for this venue or time."}
          </p>
          {!embedded && !isLoading && !air && (
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60"
              data-testid="aqi-retry"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} aria-hidden="true" />
              {isFetching ? "Retrying…" : "Retry AQI"}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function OutdoorWeather({
  lat,
  lng,
  startAt,
  isRamadan,
  embedded,
}: {
  lat: number;
  lng: number;
  startAt: string;
  isRamadan: boolean;
  embedded?: boolean;
}) {
  const { locale, t } = useI18n();
  // Temperature unit: visible toggle at the point of use (FR-076), persisted
  // per user, defaulting from locale. Local useState seed keeps SSR honest.
  const [unit, setUnit] = useState<UnitSystem>(() => defaultUnitForLocale(locale));
  // Hydrate the persisted preference after mount (client only).
  useEffect(() => {
    setUnit(readUnitPref(locale));
  }, [locale]);
  const changeUnit = (u: UnitSystem) => {
    setUnit(u);
    try {
      localStorage.setItem(UNIT_PREF_KEY, u);
    } catch {
      /* preference is best-effort; the toggle still works this session */
    }
  };

  const {
    data,
    isLoading,
    isFetching: weatherFetching,
    refetch: refetchWeather,
  } = useQuery({
    queryKey: ["venue-weather", lat.toFixed(2), lng.toFixed(2), startAt.slice(0, 13)],
    enabled: !outsideForecastHorizon(startAt, VENUE_WEATHER_HORIZON_DAYS),
    queryFn: ({ signal }) => fetchVenueForecast({ lat, lng, at: startAt, signal }),
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
  });

  const airQuery = useVenueAirQuality(lat, lng, startAt);
  const {
    data: air,
    isLoading: airLoading,
    isFetching: airFetching,
    refetch: refetchAir,
  } = airQuery;

  if (isLoading && !data) {
    return (
      <div role="status" aria-label="Loading weather and air-quality forecast" className="mt-4 h-[112px] animate-pulse rounded-2xl border border-border bg-card/40 motion-reduce:animate-none" />
    );
  }
  if (!data) {
    const ahead = outsideForecastHorizon(startAt, VENUE_WEATHER_HORIZON_DAYS);
    return (
      <div className="mt-4 space-y-2">
        <div role={ahead ? "status" : "alert"} className="flex flex-col gap-3 rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-pearl">{ahead ? "Kickoff forecast is on its way" : "Weather forecast unavailable"}</p>
            <p className="mt-1 text-xs leading-relaxed text-mist">
              {ahead ? forecastPendingCopy("weather") : "We could not load weather for this venue and kickoff time."}
            </p>
          </div>
          {!ahead && !embedded && <button
            type="button"
            onClick={() => void refetchWeather()}
            disabled={weatherFetching}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-amber-200/30 px-4 text-sm font-semibold text-pearl hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60"
          >
            <RefreshCw className={cn("h-4 w-4", weatherFetching && "animate-spin")} aria-hidden="true" />
            {weatherFetching ? "Retrying…" : "Retry weather"}
          </button>}
        </div>
        <AirQualityPanel
          air={air ?? null}
          isLoading={airLoading}
          isFetching={airFetching}
          onRetry={() => void refetchAir()}
          startAt={startAt}
          embedded={embedded}
        />
      </div>
    );
  }

  const accent = toneAccent(data.tone);
  const copy = getWeatherCopy({ tone: data.tone, isRamadan });
  const airAcc = air ? aqiAccent(air.usBand) : null;

  return (
    <div className={cn("mt-4 overflow-hidden rounded-2xl border bg-card/30", accent.ring)}>
      <div className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className={cn("h-1.5 w-1.5 rounded-full", accent.dot)} />
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-mist">
            {t("sd.weather.kickoffForecast")}
          </p>
        </div>
        <span
          data-testid="weather-condition"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
            accent.ring,
            accent.text,
          )}
        >
          <WeatherGlyph code={data.weatherCode} className="h-3.5 w-3.5" />
          {data.condition}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5 px-3 py-3" data-testid="weather-facts">
        <Cell
          icon={<Thermometer className="h-3.5 w-3.5" />}
          label="Temp"
          value={formatTemp(data.tempC, unit)}
        />
        <Cell
          icon={<CloudRain className="h-3.5 w-3.5" />}
          label="Rain"
          value={data.precipitationProb == null ? "—" : `${Math.round(data.precipitationProb)}% · ${rainWord(data.precipitationProb)}`}
        />
        <Cell
          icon={<Wind className="h-3.5 w-3.5" />}
          label="Wind"
          value={formatWind(data.windKph, unit)}
        />
        <Cell
          icon={<Sun className="h-3.5 w-3.5" />}
          label="UV"
          value={uvWord(data.uvIndex)}
        />
        <AirCell air={air ?? null} isLoading={airLoading} accentText={airAcc?.text} />
      </div>
      <p className={cn("px-4 py-2.5 text-[12px] leading-snug", accent.text)}>{copy}</p>

      <div className="flex flex-col gap-2 border-t border-white/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] leading-relaxed text-mist">
            Weather forecast for {formatSourceTime(data.forecastFor, data.timezone)} · Open-Meteo ·
            {" "}retrieved {formatSourceTime(data.fetchedAt, data.timezone)}.
          </p>
          {air ? (
            <p className="mt-1 text-[10px] leading-relaxed text-mist" data-testid="aqi-source-freshness">
              US AQI {air.usAqi == null ? "unavailable" : Math.round(air.usAqi)}
              {air.usAqi != null ? ` · ${aqiLabel(air.usAqi)}` : ""} · Open-Meteo CAMS air-quality forecast for {formatSourceTime(air.forecastFor, air.timezone)}; retrieved {formatSourceTime(air.fetchedAt, air.timezone)}. Model forecast, not a local monitor.
            </p>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-mist" role={airLoading ? "status" : "alert"}>
              <span>{airLoading ? "Loading air-quality forecast…" : "Air-quality forecast unavailable for this time."}</span>
              {!embedded && !airLoading && (
                <button type="button" onClick={() => void refetchAir()} disabled={airFetching} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 text-xs font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60" data-testid="aqi-retry">
                  <RefreshCw className={cn("h-3.5 w-3.5", airFetching && "animate-spin")} aria-hidden="true" />
                  {airFetching ? "Retrying…" : "Retry AQI"}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
          <UnitToggle unit={unit} onChange={changeUnit} />
        </div>
      </div>

      {(data.hourlyForecast?.length ?? 0) > 0 ? (
        <PerkGate perk="weather.advanced">
          <div className="border-t border-white/5 px-4 py-3" data-testid="weather-hourly-forecast">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              {t("sd.weather.hourly")}
            </p>
            <p className="mt-1 text-[10px] text-mist">Following hours from the kickoff forecast · Open-Meteo</p>
            <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {data.hourlyForecast!.map((hour) => (
                <div key={hour.at} className="rounded-lg border border-white/5 bg-white/[0.03] px-1 py-1.5 text-center">
                  <div className="text-[9px] text-mist">{formatHour(hour.at, data.timezone)}</div>
                  <div className="font-display text-sm font-bold text-pearl">{formatTemp(hour.tempC, unit)}</div>
                  <div className="text-[9px] text-mist">Rain {hour.precipitationProb == null ? "—" : `${Math.round(hour.precipitationProb)}%`}</div>
                </div>
              ))}
            </div>
          </div>
        </PerkGate>
      ) : (
        <p role="status" className="border-t border-white/5 px-4 py-3 text-[11px] text-mist" data-testid="weather-hourly-unavailable">
          {t("sd.weather.hourlyUnavailable")}
        </p>
      )}
    </div>
  );
}

function AirQualityPanel({
  air,
  isLoading,
  isFetching,
  onRetry,
  startAt,
  embedded,
}: {
  air: VenueAirQuality | null;
  startAt: string;
  isLoading: boolean;
  isFetching: boolean;
  onRetry: () => void;
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const value = air?.usAqi ?? null;
  const band = air?.usBand ?? null;
  const hasValue = value != null;
  const acc = aqiAccent(band);
  // One sentence: the advisory when the air warrants one, otherwise a plain
  // statement that no advisory applies. Never a number-and-jargon wall.
  const sentence = hasValue
    ? getAirQualityCopy(band) ?? "No air-quality advisory for this time."
    : isLoading
      ? "Loading the air-quality forecast…"
      : outsideForecastHorizon(startAt, VENUE_AIR_HORIZON_DAYS)
        ? forecastPendingCopy("air")
        : "We could not load air quality for this venue and time.";

  return (
    <section
      aria-label={t("sd.weather.aqiAria")}
      className="rounded-2xl border border-border bg-card/25 px-3.5 py-3"
      data-testid="aqi-forecast-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AqiRing value={value} band={band} size={48} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" /> Outdoor air near venue
            </p>
            <p className={cn("mt-1 text-sm font-semibold", acc.text)} aria-live="polite">
              {hasValue ? aqiLabel(value) : isLoading ? "Checking air quality…" :
                outsideForecastHorizon(startAt, VENUE_AIR_HORIZON_DAYS) ? "Air outlook coming soon" : "Air quality unavailable"}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-mist">{sentence}</p>
          </div>
        </div>
        {!embedded && !isLoading && !air &&
          !outsideForecastHorizon(startAt, VENUE_AIR_HORIZON_DAYS) && (
          <button
            type="button"
            onClick={onRetry}
            disabled={isFetching}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60"
            data-testid="aqi-retry"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} aria-hidden="true" />
            {isFetching ? "Retrying…" : "Retry AQI"}
          </button>
        )}
      </div>
      {air ? (
        <p className="mt-2 text-[10px] leading-relaxed text-mist">
          US AQI · Open-Meteo CAMS forecast for {formatSourceTime(air.forecastFor, air.timezone)} ·
          retrieved {formatSourceTime(air.fetchedAt, air.timezone)}. Model forecast, not a local monitor.
        </p>
      ) : null}
    </section>
  );
}

/**
 * Breathing US-AQI ring. The arc fills across the 0–300 range; the soft glow
 * behind it pulses only when the visitor allows motion.
 */
function AqiRing({
  value,
  band,
  size,
  valueClass,
}: {
  value: number | null;
  band: AqiBand | null;
  size: number;
  valueClass?: string;
}) {
  const fraction = aqiRingFraction(value);
  const acc = aqiAccent(band);
  const stroke = size >= 44 ? 3 : 2.5;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const hasValue = value != null;

  return (
    <span
      className="relative inline-grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={
        hasValue
          ? `US AQI ${Math.round(value!)}: ${aqiLabel(value)}`
          : "US AQI unavailable"
      }
    >
      {hasValue ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-1 rounded-full opacity-20 blur-[6px] motion-safe:animate-pulse",
            acc.dot,
          )}
        />
      ) : null}
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-white/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          className={cn(
            acc.stroke,
            "transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none",
          )}
        />
      </svg>
      <span
        className={cn(
          "absolute font-display font-bold text-pearl",
          size >= 44 ? "text-sm" : "text-[11px]",
          valueClass,
        )}
      >
        {hasValue ? Math.round(value!) : "—"}
      </span>
    </span>
  );
}

function AirCell({
  air,
  isLoading,
  accentText,
}: {
  air: VenueAirQuality | null;
  isLoading: boolean;
  accentText?: string;
}) {
  const value = air?.usAqi ?? null;
  const hasValue = value != null;
  return (
    <div className="flex min-w-[4.25rem] flex-1 basis-[calc(33.333%-0.375rem)] flex-col items-center gap-0.5 rounded-xl border border-white/5 bg-white/[0.03] px-2 py-2">
      {isLoading && !hasValue ? (
        <span className="h-9 w-9 animate-pulse rounded-full bg-mist/15 motion-reduce:animate-none" />
      ) : (
        <AqiRing value={value} band={air?.usBand ?? null} size={36} valueClass={accentText} />
      )}
      <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-mist">US AQI</span>
    </div>
  );
}

function AirReadout({
  air,
  isLoading,
  compact,
}: {
  air: VenueAirQuality | null;
  isLoading: boolean;
  compact?: boolean;
}) {
  const value = air?.usAqi ?? null;
  const acc = aqiAccent(air?.usBand ?? null);

  if (isLoading && !air) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-mist/30 animate-pulse motion-reduce:animate-none" />
        <span className="h-3 w-12 animate-pulse rounded bg-mist/15 motion-reduce:animate-none" />
      </span>
    );
  }

  if (!air) {
    return <span className="text-[12px] text-mist">Unavailable</span>;
  }

  if (value == null) {
    return <span className="text-[12px] text-mist">US AQI unavailable</span>;
  }

  return (
    <span className={cn("inline-flex items-center gap-1.5", acc.text)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", acc.dot)} />
      <span className={cn("font-semibold", compact ? "text-[12px]" : "text-sm")}>
        {aqiLabel(value)}
      </span>
      <span className="text-[11px] text-mist">{Math.round(value)}</span>
    </span>
  );
}

function UnitToggle({
  unit,
  onChange,
}: {
  unit: UnitSystem;
  onChange: (u: UnitSystem) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="tablist"
      aria-label={t("sd.weather.tempUnitAria")}
      className="inline-flex shrink-0 rounded-full border border-white/10 bg-white/[0.03] p-0.5 text-[10px] font-bold uppercase tracking-[0.18em]"
    >
      {(["metric", "imperial"] as const).map((u) => {
        const active = unit === u;
        return (
          <button
            key={u}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(u)}
            className={cn(
              "rounded-full px-2.5 py-1 transition-colors",
              active ? "bg-emerald-core/20 text-emerald-glow" : "text-mist hover:text-pearl",
            )}
          >
            {u === "metric" ? "°C" : "°F"}
          </button>
        );
      })}
    </div>
  );
}

function AqiAdvisorySkeleton() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-1.5 w-1.5 rounded-full bg-mist/30 animate-pulse" />
      <span className="h-3 w-40 max-w-full animate-pulse rounded bg-mist/15" />
    </span>
  );
}

/**
 * WMO weather code → icon. Deliberately static: the glyph carries meaning, so
 * it must never depend on animation, and reduced-motion visitors lose nothing.
 */
function WeatherGlyph({ code, className }: { code: number | null; className?: string }) {
  const Icon =
    code == null
      ? Cloud
      : code === 0
        ? Sun
        : code <= 2
          ? CloudSun
          : code === 3
            ? Cloud
            : code <= 48
              ? CloudFog
              : code <= 67
                ? CloudRain
                : code <= 77
                  ? CloudSnow
                  : code <= 82
                    ? CloudRain
                    : code <= 86
                      ? CloudSnow
                      : CloudLightning;
  return <Icon className={className} aria-hidden="true" />;
}

function Cell({
  icon,
  label,
  value,
  valueClass,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex min-w-[4.25rem] flex-1 basis-[calc(33.333%-0.375rem)] flex-col items-center gap-0.5 rounded-xl border border-white/5 bg-white/[0.03] px-2 py-2">
      <span className="text-mist">{icon}</span>
      <span className={cn("font-display text-sm font-bold text-pearl", valueClass)}>{value}</span>
      <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-mist">{label}</span>
    </div>
  );
}

export { Cloud as WeatherIcon };
