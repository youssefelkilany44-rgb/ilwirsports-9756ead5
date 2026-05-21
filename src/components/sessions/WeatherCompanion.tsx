/**
 * WeatherCompanion — a calm, premium weather card shown on session detail.
 *
 * Two variants:
 *  - Indoor: emerald reassurance card, no network call.
 *  - Outdoor: 5-cell snapshot (temp / rain / wind / UV / condition) +
 *    athlete-tone guidance footer. Driven by Open-Meteo via React Query.
 */
import { useQuery } from "@tanstack/react-query";
import {
  Cloud,
  CloudRain,
  Home,
  Leaf,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import {
  aqiAccent,
  aqiLabel,
  fetchVenueAirQuality,
  fetchVenueForecast,
  getAirQualityCopy,
  getWeatherCopy,
  toneAccent,
} from "@/lib/weather";
import { cn } from "@/lib/utils";

type Props = {
  venueType: "indoor" | "outdoor" | string | null | undefined;
  lat: number | null | undefined;
  lng: number | null | undefined;
  startAt: string | null | undefined;
  isRamadan?: boolean;
};

export function WeatherCompanion({
  venueType,
  lat,
  lng,
  startAt,
  isRamadan = false,
}: Props) {
  const isIndoor = venueType === "indoor";

  if (isIndoor) {
    return (
      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-emerald-core/25 bg-emerald-core/[0.06] p-3.5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
          <Home className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-glow">
            Indoor venue
          </p>
          <p className="mt-0.5 text-sm leading-snug text-pearl">
            Protected from weather — session continues regardless of rain.
          </p>
        </div>
      </div>
    );
  }

  if (
    venueType !== "outdoor" ||
    lat == null ||
    lng == null ||
    !startAt
  ) {
    return null;
  }

  return (
    <OutdoorWeather
      lat={lat}
      lng={lng}
      startAt={startAt}
      isRamadan={isRamadan}
    />
  );
}

function OutdoorWeather({
  lat,
  lng,
  startAt,
  isRamadan,
}: {
  lat: number;
  lng: number;
  startAt: string;
  isRamadan: boolean;
}) {
  const { data, isLoading } = useQuery({
    queryKey: [
      "venue-weather",
      lat.toFixed(2),
      lng.toFixed(2),
      startAt.slice(0, 13), // hour granularity
    ],
    queryFn: ({ signal }) =>
      fetchVenueForecast({ lat, lng, at: startAt, signal }),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
  });

  // Air quality runs as a parallel, independent query. If it fails or is
  // missing the weather card still renders — air is additive, never blocking.
  const { data: air } = useQuery({
    queryKey: [
      "venue-aqi",
      lat.toFixed(2),
      lng.toFixed(2),
      startAt.slice(0, 13),
    ],
    queryFn: ({ signal }) =>
      fetchVenueAirQuality({ lat, lng, at: startAt, signal }),
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
  });

  if (isLoading) {
    return (
      <div className="mt-4 h-[112px] animate-pulse rounded-2xl border border-border bg-card/40" />
    );
  }
  if (!data) return null;

  const accent = toneAccent(data.tone);
  const copy = getWeatherCopy({ tone: data.tone, isRamadan });
  const airCopy = air ? getAirQualityCopy(air.band) : null;
  const airAcc = air ? aqiAccent(air.band) : null;

  return (
    <div
      className={cn(
        "mt-4 overflow-hidden rounded-2xl border bg-card/30",
        accent.ring,
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className={cn("h-1.5 w-1.5 rounded-full", accent.dot)} />
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-mist">
            Conditions near kickoff
          </p>
        </div>
        <p
          className={cn(
            "text-[10px] font-bold uppercase tracking-[0.22em]",
            accent.text,
          )}
        >
          {data.condition}
        </p>
      </div>
      <div className="grid grid-cols-5 divide-x divide-white/5">
        <Cell
          icon={<Thermometer className="h-3.5 w-3.5" />}
          label="Temp"
          value={data.tempC != null ? `${Math.round(data.tempC)}°` : "—"}
        />
        <Cell
          icon={<CloudRain className="h-3.5 w-3.5" />}
          label="Rain"
          value={
            data.precipitationProb != null
              ? `${Math.round(data.precipitationProb)}%`
              : "—"
          }
        />
        <Cell
          icon={<Wind className="h-3.5 w-3.5" />}
          label="Wind"
          value={
            data.windKph != null ? `${Math.round(data.windKph)} kph` : "—"
          }
        />
        <Cell
          icon={<Sun className="h-3.5 w-3.5" />}
          label="UV"
          value={data.uvIndex != null ? `${Math.round(data.uvIndex)}` : "—"}
        />
        <Cell
          icon={<Leaf className="h-3.5 w-3.5" />}
          label="Air"
          value={air?.aqi != null ? aqiLabel(air.band) : "—"}
          valueClass={airAcc?.text}
        />
      </div>
      <p className={cn("px-4 py-2.5 text-[12px] leading-snug", accent.text)}>
        {copy}
      </p>
      {airCopy ? (
        <p
          className={cn(
            "border-t border-white/5 px-4 py-2 text-[11px] leading-snug",
            airAcc?.text,
          )}
        >
          <span className="mr-1.5 inline-block align-middle">
            <span
              className={cn("inline-block h-1.5 w-1.5 rounded-full", airAcc?.dot)}
            />
          </span>
          {airCopy}
        </p>
      ) : null}
    </div>
  );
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
    <div className="flex flex-col items-center gap-0.5 px-2 py-3">
      <span className="text-mist/70">{icon}</span>
      <span
        className={cn(
          "font-display text-base font-bold text-pearl",
          valueClass,
        )}
      >
        {value}
      </span>
      <span className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist/60">
        {label}
      </span>
    </div>
  );
}

export { Cloud as WeatherIcon };
