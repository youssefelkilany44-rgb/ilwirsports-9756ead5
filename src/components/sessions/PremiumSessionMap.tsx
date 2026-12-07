import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { attachResizeListeners, createInvalidator, installModalLock } from "@/lib/leaflet-resize";
import {
  createBaseLayer,
  type BaseLayerStatus,
  type MapTileProvider,
} from "@/lib/map/tile-provider";
import { getMapDirections } from "@/lib/map-directions.functions";
import { sportIcon } from "@/lib/sport-icons";
import {
  TILE_LOAD_TIMEOUT_MS,
  detectCompassSupport,
  nearbyMosquesSearchUrl,
  routedSummary,
} from "@/lib/map/session-map-links";
import { notifyOutdoorWeatherRisk } from "@/lib/weather-alerts.functions";
import { listNearbyMosques } from "@/lib/nearest-mosque.functions";
import { IlwirLuxuryMap } from "@/components/map/IlwirLuxuryMap";
import { hasWebGLSupport } from "@/components/map/MapLibreDiscoveryMap";
import { selectVenueRainWindow } from "@/lib/session-rain-window";
import { validWindDirection, windCardinal } from "@/lib/wind-direction";
import { isValidCoord, qiblaBearingDeg } from "@/lib/qibla";
import { LuxuryQiblaCompass } from "@/components/sessions/LuxuryQiblaCompass";
import { buildVenueDirectionsUrl } from "@/lib/venue-directions";
import type { PrayerMethod } from "@/lib/prayer-reference";
import { getCanonicalPrayerTimes } from "@/lib/prayer-canonical";
import { NextPrayerLine } from "@/components/sessions/NextPrayerLine";
import {
  EMPTY_VENUE_DRAFT,
  getVenueDirectionsLink,
  toVenueCoordinates,
  VENUE_DIRECTIONS_UNAVAILABLE_COPY,
} from "@/lib/venue-model";
import {
  Navigation,
  ExternalLink,
  Compass,
  MoonStar,
  Wind,
  Flame,
  MapPin,
  Droplets,
  Sunset,
  Sun,
  Thermometer,
  ShieldAlert,
  ShieldCheck,
  CloudRain,
  CloudLightning,
  Cloud,
  CloudSnow,
  CloudFog,
  CloudSun,
  BellRing,
} from "lucide-react";

type Props = {
  sessionId: string;
  lat: number;
  lng: number;
  title: string;
  venueName?: string | null;
  venueAddress?: string | null;
  sport?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  playFormat?: string | null;
  joinedCount?: number | null;
  capacity?: number;
  isHost?: boolean;
  joinsLocked?: boolean | null;
  sessionEnded?: boolean;
  height?: number;
  /** 030 T020: inside VenuePrayerSurface the parent owns the single Retry. */
  embedded?: boolean;
};

const MECCA = { lat: 21.4225, lng: 39.8262 };

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function qiblaBearing(from: { lat: number; lng: number }) {
  const φ1 = (from.lat * Math.PI) / 180;
  const φ2 = (MECCA.lat * Math.PI) / 180;
  const Δλ = ((MECCA.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export type MosqueLike = { lat: number; lng: number };

/**
 * Rank mosques by straight-line (haversine) distance from the SESSION's
 * coordinates. The nearest is index 0, and every returned entry is also a
 * marker the Leaflet layer renders. Pure: no Leaflet, no network — so the
 * "nearest mosque" selection can be unit-tested without mounting a map and is
 * always anchored to the session, never to an arbitrary / fabricated origin.
 */
export function rankNearestMosque<T extends MosqueLike>(
  mosques: T[],
  sessionLat: number,
  sessionLng: number,
): Array<T & { distanceKm: number }> {
  if (!Number.isFinite(sessionLat) || !Number.isFinite(sessionLng) || !Array.isArray(mosques)) {
    return [];
  }
  return mosques
    .map((m) => ({
      ...m,
      distanceKm:
        Number.isFinite(m.lat) && Number.isFinite(m.lng)
          ? haversineKm({ lat: sessionLat, lng: sessionLng }, { lat: m.lat, lng: m.lng })
          : Number.POSITIVE_INFINITY,
    }))
    .filter((m) => Number.isFinite(m.distanceKm))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * A missing provider / "unavailable" result is NOT the same as a legitimate
 * empty result. The UI shows an error + Retry for the former and "no markers
 * yet" for the latter — never collapses the two into one empty state.
 */
export function isUnavailableResult(res: unknown): boolean {
  if (res == null || typeof res !== "object") return true;
  const r = res as { mosques?: unknown; reason?: unknown };
  if (!Array.isArray(r.mosques)) return true;
  return r.reason === "unavailable";
}

// ── Weather code mapping (Open-Meteo WMO codes) ────────────────────────
type WxKind = "clear" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "storm";

function weatherKind(code: number): WxKind {
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 67) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 80 && code <= 82) return "rain";
  if (code >= 95) return "storm";
  return "clear";
}

function weatherLabel(code: number): string {
  switch (weatherKind(code)) {
    case "clear":
      return "Clear sky";
    case "partly":
      return "Mostly clear";
    case "cloudy":
      return "Cloudy";
    case "fog":
      return "Foggy";
    case "rain":
      return "Rain";
    case "snow":
      return "Snow";
    case "storm":
      return "Thunderstorm";
  }
}

function WeatherGlyph({ kind, className }: { kind: WxKind; className?: string }) {
  const cls = `h-4 w-4 ${className ?? ""}`;
  switch (kind) {
    case "clear":
      return <Sun className={cls} />;
    case "partly":
      return <CloudSun className={cls} />;
    case "cloudy":
      return <Cloud className={cls} />;
    case "fog":
      return <CloudFog className={cls} />;
    case "rain":
      return <CloudRain className={cls} />;
    case "snow":
      return <CloudSnow className={cls} />;
    case "storm":
      return <CloudLightning className={cls} />;
  }
}

// ── Outdoor detection ──────────────────────────────────────────────────
const OUTDOOR_HINTS = [
  "outdoor",
  "trail",
  "hike",
  "hiking",
  "cycling",
  "bike",
  "ride",
  "football",
  "soccer",
  "park",
  "beach",
  "rooftop",
  "open",
  "field",
  "court",
  "run",
  "running",
  "skate",
  "surf",
  "golf",
];
const INDOOR_HINTS = ["indoor", "studio", "gym", "hall", "arena (indoor)"];

function isOutdoorContext(
  sport: string | null | undefined,
  venue: string | null | undefined,
  address: string | null | undefined,
) {
  const haystack = `${sport ?? ""} ${venue ?? ""} ${address ?? ""}`.toLowerCase();
  if (INDOOR_HINTS.some((h) => haystack.includes(h))) return false;
  return OUTDOOR_HINTS.some((h) => haystack.includes(h));
}

// ── Session-window forecast analysis ───────────────────────────────────
type HourlyForecast = {
  time: string[];
  precipitation_probability: number[];
  weather_code: number[];
  wind_speed_10m: number[];
  uv_index: number[];
  apparent_temperature: number[];
  relative_humidity_2m: number[];
};

type CurrentWx = {
  temp: number;
  feels: number;
  humidity: number;
  code: number;
  wind: number;
  /** Open-Meteo current wind direction in degrees *from* North; optional. */
  windDirection: number | null;
  uv: number;
  sunrise: string | null;
  sunset: string | null;
  observedAt: string;
};

const WX_CODES = new Set([
  0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86,
  95, 96, 97, 99,
]);
const finiteWeatherNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const weatherTimeIso = (value: unknown): string | null => {
  if (!finiteWeatherNumber(value)) return null;
  const date = new Date(value * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

type RiskTone = "ideal" | "low" | "moderate" | "storm";

type SessionRisk = {
  tone: RiskTone;
  badge: string;
  message: string;
  comfort: number; // 0-100
  rainPct: number | null;
  hasStorm: boolean;
  maxWind: number | null;
  maxUv: number | null;
  feels: number | null;
};

/** Metric truth table for this map surface.
 * - Distance: browser geolocation → haversine; rendered only as straight-line.
 * - Forecast/current weather: Open-Meteo response for venue coordinates and
 *   session window; probabilistic copy only, hidden/error-labelled if fetch fails.
 * - Mosque/prayer/Qibla: Aladhan/Overpass + coordinate math; no attendance or
 *   venue quality claims are derived from these signals.
 * - Roster: joinedCount/capacity props from the session detail payload; copy
 *   says Active roster, never attended/no-show.
 */

function analyzeWindow(
  hourly: HourlyForecast | null,
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  current: CurrentWx | null,
  sport: string | null | undefined,
): SessionRisk | null {
  if (!hourly || !hourly.time?.length) return null;
  const start = startAt ? new Date(startAt) : new Date();
  const end = endAt ? new Date(endAt) : new Date(start.getTime() + 2 * 60 * 60 * 1000);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start)
    return null;

  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < hourly.time.length; i++) {
    const t = new Date(hourly.time[i]).getTime();
    if (t < start.getTime() - 60 * 60 * 1000) continue;
    if (t > end.getTime() + 60 * 60 * 1000) break;
    if (firstIdx === -1) firstIdx = i;
    lastIdx = i;
  }
  if (firstIdx === -1) return null;

  let rainPct = 0;
  let earlyRain = 0;
  let lateRain = 0;
  let hasStorm = false;
  let maxWind = 0;
  let maxUv = 0;
  let feelsSum = 0;
  let count = 0;
  const mid = Math.floor((firstIdx + lastIdx) / 2);

  for (let i = firstIdx; i <= lastIdx; i++) {
    const pct = hourly.precipitation_probability?.[i] ?? 0;
    rainPct = Math.max(rainPct, pct);
    if (i <= mid) earlyRain = Math.max(earlyRain, pct);
    else lateRain = Math.max(lateRain, pct);
    const code = hourly.weather_code?.[i] ?? 0;
    if (weatherKind(code) === "storm") hasStorm = true;
    maxWind = Math.max(maxWind, hourly.wind_speed_10m?.[i] ?? 0);
    maxUv = Math.max(maxUv, hourly.uv_index?.[i] ?? 0);
    feelsSum += hourly.apparent_temperature?.[i] ?? current?.feels ?? 0;
    count++;
  }
  const feels = count ? feelsSum / count : (current?.feels ?? null);

  // Decide tone (probabilistic — never claim certainty)
  let tone: RiskTone = "ideal";
  if (hasStorm || rainPct >= 70) tone = "storm";
  else if (rainPct >= 40 || maxWind >= 35 || (feels != null && (feels >= 35 || feels <= 2)))
    tone = "moderate";
  else if (rainPct >= 20 || maxWind >= 22) tone = "low";

  const sportLabel = (sport ?? "session").toLowerCase();

  // Compose message from forecast — no certainty claims, no marketing verdicts.
  let message = `Open-Meteo forecast near session time for your ${sportLabel}.`;
  let badge = "Forecast";

  if (tone === "storm") {
    badge = "Storm watch";
    message = hasStorm
      ? "Possible thunderstorm in the area — keep an eye on the sky."
      : "High chance of rain through the session — bring backup gear.";
  } else if (tone === "moderate") {
    badge = "Moderate weather risk";
    if (lateRain >= 40 && earlyRain < 30) {
      message = "Rain likely in the second half of the forecast window.";
    } else if (earlyRain >= 40 && lateRain < 30) {
      message = "Showers possible early in the forecast window.";
    } else if (rainPct >= 40) {
      message = "Rain expected during your session window — pack a layer.";
    } else if (maxWind >= 35) {
      message = "Strong wind expected in the forecast — long passes may drift.";
    } else if (feels != null && feels >= 35) {
      message = "Hot conditions forecast — hydrate early and pace yourself.";
    } else if (feels != null && feels <= 2) {
      message = "Cold conditions forecast — warm up longer than usual.";
    }
  } else if (tone === "low") {
    badge = "Low rain risk";
    if (rainPct >= 20) message = `Light chance of showers in the forecast for your ${sportLabel}.`;
    else if (maxWind >= 22) message = "Breezy conditions in the forecast window.";
    else message = `Low rain risk in the forecast for your ${sportLabel}.`;
  } else {
    badge = "Forecast";
    const hour = start.getHours();
    if (hour >= 18 || hour < 6) message = "Cool evening conditions in the forecast window.";
    else if (maxUv >= 7)
      message = `High UV forecast for your ${sportLabel} — sun protection recommended.`;
    else message = `Open-Meteo forecast near session time for your ${sportLabel}.`;
  }

  // Comfort score (0-100) — purely heuristic, never shown as precise %
  let comfort = 100;
  comfort -= Math.min(50, rainPct * 0.6);
  if (hasStorm) comfort -= 30;
  if (maxWind >= 22) comfort -= Math.min(20, (maxWind - 22) * 1.5);
  if (feels != null) {
    if (feels >= 30) comfort -= Math.min(25, (feels - 30) * 3);
    if (feels <= 8) comfort -= Math.min(25, (8 - feels) * 2.5);
  }
  if (maxUv >= 8) comfort -= 8;
  comfort = Math.max(15, Math.min(100, Math.round(comfort)));

  return {
    tone,
    badge,
    message,
    comfort,
    rainPct: Math.round(rainPct),
    hasStorm,
    maxWind: Math.round(maxWind),
    maxUv: Math.round(maxUv * 10) / 10,
    feels: feels != null ? Math.round(feels) : null,
  };
}

// ── Prayer helpers ─────────────────────────────────────────────────────
function to12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

/** Short timezone label (e.g. "GMT+8", "PDT") for a given IANA tz. */
export function tzShortName(tz: string | null | undefined): string {
  if (!tz) return "";
  try {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

/** Cardinal direction text from a compass bearing (0..360). */
export function cardinalFromBearing(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  const names = [
    "north",
    "north-east",
    "east",
    "south-east",
    "south",
    "south-west",
    "west",
    "north-west",
  ];
  return names[Math.round(d / 45) % 8];
}

// Prayer selection + label logic is shared with PrayerContextPanel — see
// `src/lib/prayer-next.ts` (DST-safe, mirrors the server getVenuePrayerContext).
// The chip render itself lives in `NextPrayerLine`.
import { selectNextPrayer, PRAYER_ENCOURAGEMENT } from "@/lib/prayer-next";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

// ── Qibla guidance from arrow rotation (Δ in degrees, -180..180) ───────
function qiblaGuidance(deltaDeg: number): string {
  const d = ((deltaDeg + 540) % 360) - 180; // normalize to -180..180
  const a = Math.abs(d);
  if (a < 8) return "Facing Qibla";
  if (a >= 170) return "Qibla behind you";
  if (d > 0) {
    if (a < 35) return "Qibla slightly right";
    if (a < 80) return "Qibla ahead-right";
    if (a < 110) return "Qibla to your right";
    return "Qibla behind-right";
  } else {
    if (a < 35) return "Qibla slightly left";
    if (a < 80) return "Qibla ahead-left";
    if (a < 110) return "Qibla to your left";
    return "Qibla behind-left";
  }
}

/** Escape a string for use inside a double-quoted HTML attribute. Both marker
 *  builders below interpolate live data (session title, mosque name) into
 *  Leaflet divIcon HTML, which is injected as raw markup. */
function escapeAttr(s: string): string {
  return String(s ?? "").replace(
    /[<>&"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c] as string,
  );
}

/**
 * The session marker's Leaflet divIcon HTML.
 *
 * D11-F4 (Phase D): axe reported `aria-command-name` — the marker
 * `div[role="button"]` had no accessible name. Leaflet injects this string as
 * raw HTML inside the marker element, so the name has to be carried in the
 * markup itself, exactly as `SessionMapView`'s `ilwir-pin` and
 * `VenueMapPicker`'s `ilwir-venue-pin` already do. A pulsing dot on a map is
 * an image to assistive tech: `role="img"` plus the session title.
 */
function pulseIconHTML(title: string, sport?: string | null) {
  // Sport-specific glyph from the shared sport-icons map (📍 when unknown).
  return `
  <div class="psm-marker" role="img" aria-label="${escapeAttr(title)}">
    <span class="psm-pulse psm-pulse-1"></span>
    <span class="psm-core"><span class="psm-sport" aria-hidden="true">${sportIcon(sport)}</span></span>
  </div>`;
}

export function PremiumSessionMap(props: Props) {
  const { t: tr } = useI18n();
  const {
    lat,
    lng,
    title,
    venueName,
    venueAddress,
    sport,
    startAt,
    endAt,
    playFormat,
    joinedCount = null,
    capacity = 0,
    isHost = false,
    sessionEnded = false,
    height = 320,
    embedded = false,
  } = props;

  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const [mapInitialized, setMapInitialized] = useState(false);
  const [tileProvider, setTileProvider] = useState<MapTileProvider>("osm");
  const [tileStatus, setTileStatus] = useState<BaseLayerStatus>("loading");
  const [webglFailed, setWebglFailed] = useState(false);
  const routeLayerRef = useRef<import("leaflet").Polyline | null>(null);
  const gpsMarkerRef = useRef<import("leaflet").CircleMarker | null>(null);
  const leafletLibRef = useRef<typeof import("leaflet") | null>(null);
  const fetchRoute = useServerFn(getMapDirections);
  const [route, setRoute] = useState<{
    distanceM: number;
    durationS: number;
    coords?: Array<[number, number]>;
  } | null>(null);

  // userPos is derived from the explicit Qibla GPS opt-in below — see
  // `qiblaGpsPos`. Kept as a variable so distance-to-venue math still works
  // when (and only when) the user has granted GPS.

  const [current, setCurrent] = useState<CurrentWx | null>(null);
  const [hourly, setHourly] = useState<HourlyForecast | null>(null);
  const [wxStatus, setWxStatus] = useState<"loading" | "ready" | "error">("loading");
  const [wxAttempt, setWxAttempt] = useState(0);
  const [timings, setTimings] = useState<Record<string, string> | null>(null);
  const [prayerTz, setPrayerTz] = useState<string | null>(null);
  const [prayerMethod, setPrayerMethod] = useState<PrayerMethod | null>(null);
  const [prayerFetchedAt, setPrayerFetchedAt] = useState<number | null>(null);
  const [prayerAuthority, setPrayerAuthority] = useState<
    | { kind: "official"; label: string; sublabel: string }
    | { kind: "calculated"; method: PrayerMethod }
    | null
  >(null);
  const [mosque, setMosque] = useState<{
    name: string;
    lat: number;
    lng: number;
    km: number;
  } | null>(null);
  const [mosques, setMosques] = useState<
    Array<{
      name: string;
      lat: number;
      lng: number;
      km: number;
      osm_url: string;
      address: string | null;
    }>
  >([]);
  const mosqueLayerRef = useRef<import("leaflet").LayerGroup | null>(null);

  // Device heading (for live compass). Falls back to bearing-from-north.
  const [heading, setHeading] = useState<number | null>(null);
  const [orientReady, setOrientReady] = useState(false);
  const [compassStatus, setCompassStatus] = useState<
    "idle" | "unsupported" | "denied" | "unavailable"
  >(() =>
    typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined"
      ? "unsupported"
      : "idle",
  );

  // Qibla GPS source. A 24/7 automatic bearing is attempted from the user's
  // coordinates on mount (see the auto effect below); the explicit
  // "Use my location" button remains a conscious manual re-request. The source
  // label ("From your current location" vs "From session venue") always reflects
  // whichever origin actually drives the bearing — never a fabricated one.
  const [qiblaGpsPos, setQiblaGpsPos] = useState<{ lat: number; lng: number } | null>(null);
  const [qiblaGpsAccuracy, setQiblaGpsAccuracy] = useState<number | null>(null);
  const [qiblaConfirmOpen, setQiblaConfirmOpen] = useState(false);
  const [qiblaGpsStatus, setQiblaGpsStatus] = useState<
    "idle" | "requesting" | "granted" | "denied" | "unsupported"
  >(() => (typeof navigator === "undefined" || !navigator.geolocation ? "unsupported" : "idle"));

  const requestQiblaGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setQiblaGpsStatus("unsupported");
      return;
    }
    setQiblaGpsStatus("requesting");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setQiblaGpsPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setQiblaGpsAccuracy(typeof pos.coords.accuracy === "number" ? pos.coords.accuracy : null);
        setQiblaGpsStatus("granted");
      },
      () => setQiblaGpsStatus("denied"),
      { enableHighAccuracy: true, maximumAge: 60 * 1000, timeout: 8000 },
    );
  };

  // Lazy-mount map
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      if (!ref.current) return;
      const L = (await import("leaflet")).default;
      leafletLibRef.current = L;
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !ref.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current, {
          zoomControl: false,
          attributionControl: false,
          scrollWheelZoom: true,
          touchZoom: true,
          dragging: true,
          doubleClickZoom: true,
        }).setView([lat, lng], 14);
        createBaseLayer(L, {
          onProviderChange: setTileProvider,
          onStatusChange: setTileStatus,
        }).addTo(mapRef.current);

        const icon = L.divIcon({
          className: "psm-divicon",
          html: pulseIconHTML(title, sport),
          iconSize: [56, 56],
          iconAnchor: [28, 28],
        });
        L.marker([lat, lng], { icon }).addTo(mapRef.current);
        setMapInitialized(true);

        mapRef.current.on("dblclick", () =>
          mapRef.current?.flyTo([lat, lng], 16, { duration: 0.8 }),
        );
      }
      const invalidate = createInvalidator(() => mapRef.current);
      const detachResize = attachResizeListeners(ref.current, invalidate);
      const detachLock = installModalLock(() => mapRef.current);
      cleanup = () => {
        detachResize();
        detachLock();
        mapRef.current?.remove();
        mapRef.current = null;
        setMapInitialized(false);
      };
    })().catch(() => {
      if (!cancelled) setTileStatus("failed");
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [lat, lng]);

  // T031 — 24/7 automatic Qibla bearing from the user's coordinates. One
  // low-power fix on mount / whenever the venue changes; compute the bearing
  // with the shared great-circle helper and populate the existing GPS origin +
  // accuracy state automatically. On denial or no support we silently keep the
  // SESSION VENUE origin — never fabricate a fix, never log raw coordinates.
  // The explicit "Use my location" button stays a manual re-request.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    let cancelled = false;
    const readFix = () => {
      if (cancelled) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          const la = pos?.coords?.latitude;
          const ln = pos?.coords?.longitude;
          if (typeof la !== "number" || typeof ln !== "number" || !isValidCoord(la, ln)) return;
          const bearing = qiblaBearingDeg(la, ln);
          if (!Number.isFinite(bearing)) return;
          setQiblaGpsPos({ lat: la, lng: ln });
          setQiblaGpsAccuracy(
            typeof pos?.coords?.accuracy === "number" ? pos.coords.accuracy : null,
          );
          setQiblaGpsStatus("granted");
        },
        () => {
          // Denied / unavailable → silent venue fallback, manual retry still there.
          if (!cancelled) setQiblaGpsStatus("denied");
        },
        { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 8000 },
      );
    };
    // Only read GPS automatically when the browser ALREADY granted it — never
    // trigger a permission prompt on page load. Otherwise the venue origin
    // stays, and "Use my location" remains the explicit, conscious request.
    try {
      const perms = (navigator as Navigator & { permissions?: Permissions }).permissions;
      if (perms?.query) {
        perms
          .query({ name: "geolocation" as PermissionName })
          .then((st) => {
            if (cancelled) return;
            if (st.state === "granted") readFix();
            else if (st.state === "denied") setQiblaGpsStatus("denied");
          })
          .catch(() => undefined);
      }
    } catch {
      // Engine refuses the Permissions API → venue fallback, manual button stays.
    }
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);

  // A map that never paints a tile must not stay a black box: after the
  // timeout the labelled fallback destination card replaces it.
  useEffect(() => {
    if (tileStatus !== "loading") return;
    const id = window.setTimeout(
      () => setTileStatus((s) => (s === "loading" ? "failed" : s)),
      TILE_LOAD_TIMEOUT_MS,
    );
    return () => window.clearTimeout(id);
  }, [tileStatus, lat, lng]);

  // A consented GPS position gets its own visible pin even when the external
  // road-routing service is down. It is never a guessed start point.
  useEffect(() => {
    const L = leafletLibRef.current;
    const map = mapRef.current;
    gpsMarkerRef.current?.remove();
    gpsMarkerRef.current = null;
    if (mapInitialized && map && L && qiblaGpsPos) {
      gpsMarkerRef.current = L.circleMarker([qiblaGpsPos.lat, qiblaGpsPos.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 3,
        fillColor: "#3b82f6",
        fillOpacity: 1,
      }).addTo(map).bindTooltip("You · GPS location");
    }
    return () => {
      gpsMarkerRef.current?.remove();
      gpsMarkerRef.current = null;
    };
  }, [mapInitialized, qiblaGpsPos?.lat, qiblaGpsPos?.lng]);

  // Routed path from the viewer — ONLY when the browser granted location and
  // the signed-in Mapbox route returns real geometry. No route → nothing is
  // drawn (no straight line dressed up as a route) and no ETA is shown.
  useEffect(() => {
    setRoute(null);
    if (!qiblaGpsPos || sessionEnded) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchRoute({
          data: { from: qiblaGpsPos, to: { lat, lng }, profile: "driving" },
        });
        if (cancelled || !res?.ok || res.coords.length < 2) return;
        setRoute({ distanceM: res.distanceM, durationS: res.durationS, coords: res.coords });
        if (!mapRef.current) return;
        const L = (await import("leaflet")).default;
        if (cancelled || !mapRef.current) return;
        routeLayerRef.current?.remove();
        routeLayerRef.current = L.polyline(res.coords, {
          color: "#34d399",
          weight: 4,
          opacity: 0.9,
          className: "psm-route",
        }).addTo(mapRef.current);
        mapRef.current.fitBounds(routeLayerRef.current.getBounds(), { padding: [32, 32] });
      } catch {
        // Signed-out viewers and provider failures simply get no route.
      }
    })();
    return () => {
      cancelled = true;
      routeLayerRef.current?.remove();
      routeLayerRef.current = null;
    };
  }, [qiblaGpsPos?.lat, qiblaGpsPos?.lng, lat, lng, sessionEnded]);

  // Weather — current + hourly forecast over next 24h
  useEffect(() => {
    const ctrl = new AbortController();
    setWxStatus("loading");
    setCurrent(null);
    setHourly(null);
    (async () => {
      try {
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
          `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,uv_index` +
          `&hourly=precipitation_probability,weather_code,wind_speed_10m,uv_index,apparent_temperature,relative_humidity_2m` +
          `&daily=sunrise,sunset&forecast_days=2&timezone=auto&timeformat=unixtime`;
        const r = await fetch(url, { signal: ctrl.signal });
        if (!r.ok) throw new Error("forecast fetch failed");
        const j = await r.json();
        if (ctrl.signal.aborted) return;
        const c = j.current;
        const observedAt = weatherTimeIso(c?.time);
        if (
          !observedAt ||
          ![
            c?.temperature_2m,
            c?.apparent_temperature,
            c?.relative_humidity_2m,
            c?.weather_code,
            c?.wind_speed_10m,
            c?.uv_index,
          ].every(finiteWeatherNumber) ||
          !WX_CODES.has(c.weather_code)
        ) {
          throw new Error("incomplete current weather");
        }
        setCurrent({
          temp: Math.round(c.temperature_2m),
          feels: Math.round(c.apparent_temperature),
          humidity: Math.round(c.relative_humidity_2m),
          code: c.weather_code,
          wind: Math.round(c.wind_speed_10m),
          windDirection: validWindDirection(c.wind_direction_10m),
          uv: c.uv_index,
          sunrise: weatherTimeIso(j.daily?.sunrise?.[0]),
          sunset: weatherTimeIso(j.daily?.sunset?.[0]),
          observedAt,
        });
        const h = j.hourly;
        const times = Array.isArray(h?.time) ? h.time.map(weatherTimeIso) : [];
        const keys = [
          "precipitation_probability",
          "weather_code",
          "wind_speed_10m",
          "uv_index",
          "apparent_temperature",
          "relative_humidity_2m",
        ] as const;
        const complete =
          times.length > 0 &&
          times.every((time: string | null) => time !== null) &&
          times.every((time: string, i: number) => i === 0 || times[i - 1] <= time) &&
          keys.every(
            (key) =>
              Array.isArray(h[key]) &&
              h[key].length === times.length &&
              h[key].every(finiteWeatherNumber),
          ) &&
          h.weather_code.every((code: number) => WX_CODES.has(code));
        setHourly(complete ? { ...h, time: times } : null);
        setWxStatus("ready");
      } catch (e: unknown) {
        if (ctrl.signal.aborted || (e instanceof Error && e.name === "AbortError")) return;
        setWxStatus("error");
      }
    })();
    return () => ctrl.abort();
  }, [lat, lng, wxAttempt]);

  // Prayer times — Batch 1D+ FINAL: single canonical service. The composed
  // authority plan (JAKIM → MUIS → Diyanet mirror → AlAdhan calculated) lives
  // in `src/lib/prayer-canonical.ts` and is shared with the Deen tab and any
  // future prayer surface. Do NOT re-introduce authority-selection logic here.
  useEffect(() => {
    setTimings(null);
    setPrayerTz(null);
    setPrayerFetchedAt(null);
    setPrayerAuthority(null);
    setPrayerMethod(null);

    const ctrl = new AbortController();
    let cancelled = false;
    (async () => {
      try {
        const result = await getCanonicalPrayerTimes({
          lat,
          lng,
          at: startAt,
          signal: ctrl.signal,
        });
        if (cancelled) return;
        setTimings(result.timings);
        setPrayerTz(result.timezone);
        setPrayerFetchedAt(result.fetchedAt);
        setPrayerAuthority(
          result.authority.kind === "official"
            ? {
                kind: "official",
                label: result.authority.label,
                sublabel: result.authority.sublabel,
              }
            : { kind: "calculated", method: result.authority.method },
        );
        setPrayerMethod(result.authority.kind === "calculated" ? result.authority.method : null);
      } catch {
        /* silent — UI renders the empty prayer state */
      }
    })();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [lat, lng, startAt]);

  // User toggle for the mosque layer (venue marker is always visible)
  const [showMosques, setShowMosques] = useState(true);
  const [mosquesLoading, setMosquesLoading] = useState(false);
  const [mosquesError, setMosquesError] = useState(false);
  const [mosquesAttempt, setMosquesAttempt] = useState(0);
  const [mosquesStatus, setMosquesStatus] = useState<string>("");
  const [mosquesStaleSince, setMosquesStaleSince] = useState<string | null>(null);
  const mosquesRetryCount = useRef(0);
  const mosqueVenueKey = useRef<string | null>(null);

  // Nearby mosques — via cached/rate-limited server fn (Overpass source).
  // Guard: only run when venue lat/lng are valid finite numbers.
  const hasVenueCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);

  useEffect(() => {
    if (!hasVenueCoords) {
      setMosques([]);
      setMosque(null);
      setMosquesLoading(false);
      setMosquesError(false);
      setMosquesStatus("");
      return;
    }
    let cancelled = false;
    let autoRetryTimer: number | undefined;
    const venueKey = `${lat.toFixed(4)}:${lng.toFixed(4)}`;
    if (mosqueVenueKey.current !== venueKey) {
      // Don't show a previous venue's places under a new venue marker.
      mosqueVenueKey.current = venueKey;
      mosquesRetryCount.current = 0;
      setMosques([]);
      setMosque(null);
      setMosquesStaleSince(null);
    }
    setMosquesLoading(true);
    setMosquesError(false);
    setMosquesStatus("Finding nearby mosques…");
    (async () => {
      try {
        const res = await listNearbyMosques({
          // A retry must reach Overpass: skip the 60s miss cache.
          data: { lat, lng, radius_m: 3000, limit: 12, refresh: mosquesAttempt > 0 },
        });
        if (cancelled) return;
        if (isUnavailableResult(res)) {
          throw new Error("Mosque directory unavailable");
        }
        mosquesRetryCount.current = 0;
        setMosquesStaleSince(
          typeof (res as { stale_since?: unknown }).stale_since === "string"
            ? (res as { stale_since: string }).stale_since
            : null,
        );
        const mapped = (res?.mosques ?? []).map((m) => ({
          name: m.name,
          lat: m.lat,
          lng: m.lng,
          km: m.distance_m / 1000,
          osm_url: m.osm_url,
          address: m.address,
          kind: m.kind,
          level: m.level ?? null,
        }));
        // Anchor the nearest-mosque selection to the SESSION coordinates, not
        // merely to the provider's ordering. Pure + testable via the helper.
        const ranked = rankNearestMosque(mapped, lat, lng);
        setMosques(ranked);
        setMosque(ranked[0] ?? null);
        setMosquesStatus(
          ranked.length
            ? `${ranked.length} nearby mosque${ranked.length === 1 ? "" : "s"} loaded.`
            : "No mosque markers available yet.",
        );
      } catch {
        if (!cancelled) {
          // Preserve previously VERIFIED markers through a temporary upstream
          // outage, but never fabricate or copy markers from another venue.
          setMosquesError(true);
          setMosquesStatus(
            "Mosque directory unavailable; previously verified markers remain when available.",
          );
          // Bounded, staggered automatic retries. No refresh button required;
          // never continuously hammer community-funded Overpass endpoints.
          if (mosquesRetryCount.current < 3) {
            const delayMs = [4_000, 15_000, 60_000][mosquesRetryCount.current];
            mosquesRetryCount.current += 1;
            autoRetryTimer = window.setTimeout(() => {
              if (
                !cancelled &&
                document.visibilityState !== "hidden" &&
                navigator.onLine !== false
              ) {
                setMosquesAttempt((n) => n + 1);
              }
            }, delayMs);
          }
        }
      } finally {
        if (!cancelled) setMosquesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (autoRetryTimer) window.clearTimeout(autoRetryTimer);
    };
  }, [lat, lng, hasVenueCoords, mosquesAttempt]);

  // Recheck automatically after the player returns online or the tab resumes.
  // Never repeatedly poll while hidden or offline.
  useEffect(() => {
    if (!mosquesError) return;
    const resume = () => {
      if (document.visibilityState !== "hidden" && navigator.onLine !== false) {
        setMosquesAttempt((n) => n + 1);
      }
    };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [mosquesError]);

  // Render mosque markers as a distinct layer on the map
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = mapRef.current;
      if (!map) return;
      const L = (await import("leaflet")).default;
      if (cancelled || !mapRef.current) return;
      if (mosqueLayerRef.current) {
        mosqueLayerRef.current.remove();
        mosqueLayerRef.current = null;
      }
      if (!hasVenueCoords || !showMosques || !mosques.length) return;
      const group = L.layerGroup().addTo(mapRef.current);
      for (const m of mosques) {
        const distanceLabel =
          m.km < 1 ? tr("pp.d.m", { n: Math.round(m.km * 1000) }) : tr("pp.d.km", { n: m.km.toFixed(1) });
        // D11-F4: the mosque markers were 28×28 with 4–13 px of safe space
        // (WCAG 2.5.8 wants 24×24 including spacing, the lane task asks for
        // 44×44). The visible dot stays 28 px — the *hit area* grows to 48×48
        // by making the divIcon box larger and centring the dot inside it, so
        // neighbouring markers keep 10 px of clearance on every side. The
        // inter-marker spacing itself still needs a browser measurement.
        const icon = L.divIcon({
          className: "psm-mosque-divicon",
          html:
            `<div style="width:48px;height:48px;display:grid;place-items:center;" role="img" aria-label="${escapeAttr(
              `${m.name}, ${distanceLabel}`,
            )}">` +
            `<div class="psm-mosque-pin" aria-hidden="true">☪</div></div>`,

          iconSize: [48, 48],
          iconAnchor: [24, 24],
        });
        const dirUrl =
          buildVenueDirectionsUrl({
            latitude: m.lat,
            longitude: m.lng,
            venueName: m.name,
          }) ?? m.osm_url;
        const safeName = m.name.replace(
          /[<>&"]/g,
          (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c] as string,
        );
        const popup =
          `<div style="min-width:200px;max-width:240px;font-family:inherit;white-space:normal;word-break:break-word;">` +
          `<div style="font-weight:700;color:#0b0b0b;font-size:13px;line-height:1.25;">${safeName}</div>` +
          `<div style="color:#444;font-size:11px;margin-top:2px;">${distanceLabel}</div>` +
          `<a href="${dirUrl}" target="_blank" rel="noopener noreferrer" ` +
          `style="display:block;margin-top:8px;padding:8px 10px;background:#0a6b3b;color:#fff;text-align:center;` +
          `border-radius:8px;font-size:12px;font-weight:700;text-decoration:none;min-height:36px;line-height:20px;">Directions</a>` +
          `<div style="margin-top:6px;font-size:10px;color:#666;">Data © OpenStreetMap contributors</div>` +
          `</div>`;
        L.marker([m.lat, m.lng], { icon })
          .addTo(group)
          .bindPopup(popup, {
            closeButton: true,
            autoPan: true,
            autoPanPadding: [24, 80],
            keepInView: true,
            maxWidth: 260,
            minWidth: 200,
            className: "psm-mosque-popup",
          });
      }
      mosqueLayerRef.current = group;
    })().catch(() => {
      if (!cancelled) setMosquesStatus("Mosque markers could not be drawn. Try reopening the map.");
    });
    return () => {
      cancelled = true;
    };
  }, [mosques, showMosques, hasVenueCoords, mapInitialized]);

  // Sensor use starts only after the Qibla compass action. A pending browser
  // permission response must not attach a listener after this map unmounts.
  const compassMounted = useRef(false);
  const compassEnabling = useRef(false);
  const compassCleanup = useRef<(() => void) | null>(null);
  useEffect(() => {
    compassMounted.current = true;
    return () => {
      compassMounted.current = false;
      compassCleanup.current?.();
      compassCleanup.current = null;
    };
  }, []);

  const enableCompass = async () => {
    if (compassEnabling.current) return;
    compassEnabling.current = true;
    try {
      const orientation =
        typeof window === "undefined"
          ? undefined
          : (
              window as unknown as {
                DeviceOrientationEvent?: typeof DeviceOrientationEvent & {
                  requestPermission?: () => Promise<"granted" | "denied">;
                };
              }
            ).DeviceOrientationEvent;
      if (!orientation) {
        setCompassStatus("unsupported");
        return;
      }
      if (typeof orientation.requestPermission === "function") {
        const res = await orientation.requestPermission();
        if (!compassMounted.current) return;
        if (res !== "granted") {
          setCompassStatus("denied");
          return;
        }
      }
      compassCleanup.current?.();
      let receivedAny = false;
      const handler = (ev: DeviceOrientationEvent) => {
        const compassEvent = ev as DeviceOrientationEvent & { webkitCompassHeading?: number };
        let h: number | null = null;
        if (typeof compassEvent.webkitCompassHeading === "number")
          h = compassEvent.webkitCompassHeading;
        else if (
          (ev.absolute || ev.type === "deviceorientationabsolute") &&
          typeof ev.alpha === "number"
        )
          h = 360 - ev.alpha;
        if (h == null || !Number.isFinite(h)) return;
        receivedAny = true;
        window.clearTimeout(timeout);
        h = ((h % 360) + 360) % 360;
        setHeading((prev) => {
          if (prev == null) return h!;
          let delta = h! - prev;
          if (delta > 180) delta -= 360;
          if (delta < -180) delta += 360;
          return (prev + delta * 0.18 + 360) % 360;
        });
        setOrientReady(true);
        setCompassStatus("idle");
      };
      window.addEventListener("deviceorientationabsolute", handler as EventListener, true);
      window.addEventListener("deviceorientation", handler, true);
      compassCleanup.current = () => {
        window.clearTimeout(timeout);
        window.removeEventListener("deviceorientationabsolute", handler as EventListener, true);
        window.removeEventListener("deviceorientation", handler, true);
      };
      // If we never receive an orientation event, mark unavailable so the
      // Approximate rationale explains why the arrow isn't live.
      const timeout = window.setTimeout(() => {
        if (!receivedAny) {
          compassCleanup.current?.();
          compassCleanup.current = null;
          setCompassStatus("unavailable");
        }
      }, 2500);
    } catch {
      if (compassMounted.current) setCompassStatus("denied");
    } finally {
      compassEnabling.current = false;
    }
  };

  // Browsers that deliver orientation without a prompt (Android Chrome's
  // deviceorientationabsolute) subscribe automatically on mount. iOS Safari
  // requires a user gesture for requestPermission, so it keeps the one-tap CTA.
  // Runs once per mount — no re-request loop; cleanup is the unmount effect.
  const [compassSupport, setCompassSupport] = useState<"auto" | "needs-gesture" | "unsupported">(
    "unsupported",
  );
  useEffect(() => {
    const support = detectCompassSupport(typeof window === "undefined" ? null : window);
    setCompassSupport(support);
    if (support === "auto") void enableCompass();
    else if (support === "unsupported") setCompassStatus("unsupported");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derived
  const dist = qiblaGpsPos ? haversineKm(qiblaGpsPos, { lat, lng }) : null;
  // Drive-time intentionally removed — no routing provider is wired, so a
  // fixed-speed estimate would fabricate ETA. Distance below is haversine
  // and is labelled as straight-line.
  const driveMin: number | null = null;
  // Qibla source of truth: prefer explicit user GPS opt-in; fall back to
  // session venue coordinates. Origin flows through bearing + Kaaba distance
  // so DMS and km stay consistent with the label shown to the user.
  const qiblaOrigin = qiblaGpsPos ?? { lat, lng };
  const qiblaFromGps = qiblaGpsPos != null;
  const qibla = useMemo(() => qiblaBearing(qiblaOrigin), [qiblaOrigin.lat, qiblaOrigin.lng]);
  const qiblaRound = Math.round(qibla);
  const kaabaKm = useMemo(
    () => haversineKm(qiblaOrigin, MECCA),
    [qiblaOrigin.lat, qiblaOrigin.lng],
  );
  const qiblaDMS = useMemo(() => {
    const total = qibla;
    const d = Math.floor(total);
    const mFloat = (total - d) * 60;
    const m = Math.floor(mFloat);
    const s = Math.round((mFloat - m) * 60);
    return `${d}° ${m}′ ${s}″`;
  }, [qibla]);

  // Arrow rotation: when we have heading, arrow points to actual Qibla from current facing
  const arrowDeg = heading != null ? (qibla - heading + 360) % 360 : qibla;
  // Graceful guidance fallback when device heading isn't available:
  // give walkers a usable cardinal direction instead of a raw bearing.
  const cardinal = useMemo(() => cardinalFromBearing(qibla), [qibla]);
  const guidance = heading != null ? qiblaGuidance(arrowDeg) : `Face ${cardinal}`;
  // Drive the luxury dial: "live" only once an absolute device heading exists;
  // otherwise the 24/7 automatic bearing, with honest denied/unsupported modes.
  const compassMode: "auto" | "live" | "denied" | "unsupported" =
    heading != null
      ? "live"
      : compassStatus === "denied"
        ? "denied"
        : compassStatus === "unsupported"
          ? "unsupported"
          : "auto";

  const outdoor = isOutdoorContext(sport, venueName, venueAddress);
  const venueRain = useMemo(
    () => selectVenueRainWindow(hourly, startAt, endAt, outdoor),
    [hourly, startAt, endAt, outdoor],
  );

  // Session-window relevance: show weather only when the session is
  // happening soon (≤ 12h before start), live, or ended < 2h ago.
  // Outside this window the forecast isn't actionable, so we hide it.
  const inWindow = useMemo(() => {
    const now = Date.now();
    const start = startAt ? new Date(startAt).getTime() : null;
    const end = endAt ? new Date(endAt).getTime() : null;
    if (start == null) return true; // no time → always relevant
    if (end != null && now > end + 2 * 60 * 60 * 1000) return false; // long over
    if (now < start - 12 * 60 * 60 * 1000) return false; // far future
    return true;
  }, [startAt, endAt]);
  const risk = useMemo(
    () => analyzeWindow(hourly, startAt, endAt, current, sport),
    [hourly, startAt, endAt, current, sport],
  );
  // Gating: weather intelligence shows for ALL sports (outdoor and indoor)
  // as long as we're inside the relevant session forecast window.
  const showOutdoorIntel = risk != null && inWindow;

  // Animation class tied to the computed risk tone (NOT the raw wx kind):
  // storm → flash, moderate → rain fall, low/ideal → drift/spin.
  const wxAnimClass = useMemo(() => {
    if (!risk)
      return current ? `psm-wx-${weatherKind(current.code) === "clear" ? "clear" : "cloudy"}` : "";
    if (risk.tone === "storm") return "psm-wx-storm";
    if (risk.tone === "moderate") return "psm-wx-rain";
    if (risk.tone === "low") return "psm-wx-cloudy";
    return "psm-wx-clear";
  }, [risk, current]);

  // Host alert wiring
  const notifyFn = useServerFn(notifyOutdoorWeatherRisk);
  const [alerting, setAlerting] = useState(false);
  const sendAlert = async () => {
    if (!risk || !isHost) return;
    if (risk.tone !== "moderate" && risk.tone !== "storm") return;
    setAlerting(true);
    try {
      const res = await notifyFn({
        data: {
          sessionId: props.sessionId,
          tone: risk.tone,
          badge: risk.badge,
          message: risk.message,
        },
      });
      if (res?.sent && res.sent > 0) {
        toast.success(`Weather alert sent to ${res.sent} player${res.sent === 1 ? "" : "s"}.`);
      } else if (res?.skipped === "filtered") {
        toast("Alert filtered for some players.", {
          description: "Quiet hours, cooldowns, or notification preferences applied.",
        });
      } else {
        toast("No one to notify yet.");
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not send alert.");
    } finally {
      setAlerting(false);
    }
  };

  const wxKind = current ? weatherKind(current.code) : null;
  const wxLabel = current ? weatherLabel(current.code) : null;

  // Sunset hint
  const sunsetHint = useMemo(() => {
    if (!current?.sunset) return null;
    const sun = new Date(current.sunset);
    const now = new Date();
    const diffMin = Math.round((sun.getTime() - now.getTime()) / 60000);
    if (diffMin > 0 && diffMin < 120) return `Sunset in ${diffMin} min`;
    if (diffMin <= 0 && diffMin > -180) return "Floodlights · after sunset";
    return null;
  }, [current?.sunset]);

  const prayerRef = useMemo(() => {
    if (!startAt) return new Date();
    const d = new Date(startAt);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }, [startAt]);
  const prayer = useMemo(
    () => selectNextPrayer(timings, prayerRef, prayerTz),
    [timings, prayerRef, prayerTz],
  );
  const prayerAnchoredToSession = !!startAt;
  const prayerNearTime = prayer?.mins != null && prayer.mins <= 30;
  const prayerMsg = prayer ? PRAYER_ENCOURAGEMENT[prayer.name] : null;

  // Tone classes
  const riskTone = risk?.tone ?? "ideal";
  const toneClasses: Record<RiskTone, { ring: string; chip: string; dot: string; text: string }> = {
    ideal: {
      ring: "border-emerald-core/40",
      chip: "bg-emerald-core/15 text-emerald-glow border-emerald-core/30",
      dot: "bg-emerald-glow",
      text: "text-emerald-glow",
    },
    low: {
      ring: "border-emerald-core/30",
      chip: "bg-emerald-core/10 text-emerald-glow border-emerald-core/20",
      dot: "bg-emerald-glow",
      text: "text-emerald-glow",
    },
    moderate: {
      ring: "border-amber-300/40",
      chip: "bg-amber-300/10 text-amber-100 border-amber-300/30",
      dot: "bg-amber-300",
      text: "text-amber-100",
    },
    storm: {
      ring: "border-rose-500/50",
      chip: "bg-rose-500/10 text-rose-200 border-rose-500/30",
      dot: "bg-rose-400",
      text: "text-rose-200",
    },
  };
  const t = toneClasses[riskTone];

  const directionsLink = getVenueDirectionsLink({
    ...EMPTY_VENUE_DRAFT,
    name: venueName ?? title ?? null,
    formattedAddress: venueAddress ?? null,
    coordinates: toVenueCoordinates(lat, lng),
  });
  const directionsHref = directionsLink.available ? directionsLink.href : null;

  return (
    <div className="relative">
      <style>{`
        .psm-divicon { background: transparent; border: 0; }
        .psm-marker { position: relative; width: 56px; height: 56px; }
        .psm-pulse {
          position: absolute; inset: 0; margin: auto; width: 56px; height: 56px;
          border-radius: 9999px; border: 2px solid rgba(52,211,153,0.55);
          box-shadow: 0 0 24px 4px rgba(52,211,153,0.35);
          transform: scale(1.15); opacity: 0.8;
        }
        .psm-sport { display:grid; place-items:center; width:100%; height:100%; font-size:16px; line-height:1; }
        .psm-pulse-2 { animation-delay: 1.2s; border-color: rgba(245,200,99,0.55); box-shadow: 0 0 22px 4px rgba(245,200,99,0.30); }
        .psm-core {
          position: absolute; inset: 0; margin: auto; width: 30px; height: 30px;
          border-radius: 9999px;
          background: radial-gradient(circle at 30% 30%, #fef3c7, #f5c863 45%, #10b981 100%);
          box-shadow: 0 0 14px 3px rgba(245,200,99,0.7), 0 0 28px 6px rgba(16,185,129,0.45);
        }
        @keyframes psm-pulse {
          0% { transform: scale(0.6); opacity: 0.9; }
          80% { transform: scale(1.9); opacity: 0; }
          100% { transform: scale(1.9); opacity: 0; }
        }
        .psm-ambient {
          position: absolute; inset: -20%; pointer-events: none;
          background:
            radial-gradient(40% 40% at 30% 30%, rgba(16,185,129,0.18), transparent 60%),
            radial-gradient(40% 40% at 70% 70%, rgba(245,200,99,0.14), transparent 60%);
          filter: blur(20px);
          animation: psm-drift 14s ease-in-out infinite alternate;
        }
        @keyframes psm-drift {
          0% { transform: translate(-2%, -2%) scale(1); }
          100% { transform: translate(2%, 2%) scale(1.05); }
        }
        .psm-shell { box-shadow: inset 0 0 0 1px rgba(245,200,99,0.18), 0 20px 60px -20px rgba(16,185,129,0.35); }
        /* Raised mosque pins; ONLY placed at verified provider coordinates. */
        .psm-mosque-divicon { background:transparent; border:0; }
        .psm-mosque-pin { width:32px; height:32px; display:grid; place-items:center; cursor:pointer; touch-action:manipulation; font-size:18px; font-weight:900; color:#173421; border:1px solid rgba(255,255,255,.85); border-radius:10px 10px 45% 45%; background:linear-gradient(135deg,#fff7d5,#e8bd52 46%,#9a641e); box-shadow:inset 0 2px 2px rgba(255,255,255,.85),inset -4px -4px 9px rgba(80,38,0,.24),0 3px 0 #6c4218,0 8px 5px rgba(0,0,0,.42),0 13px 19px rgba(0,0,0,.4); transform:translateY(-3px) rotateX(12deg); transform-origin:bottom center; animation:psm-mosque-breathe 5s ease-in-out infinite; }
        @keyframes psm-mosque-breathe { 0%,100% { transform:translateY(-3px) rotateX(12deg); } 50% { transform:translateY(-6px) rotateX(12deg); } }
        @media (prefers-reduced-motion:reduce) { .psm-mosque-pin { animation:none; } }

        /* Real road route: gentle flowing dashes, never a fake path; reduced motion respected. */
        @keyframes psm-route-flow { to { stroke-dashoffset: -20; } }
        .psm-route { stroke-dasharray: 12 8; animation: psm-route-flow 1.2s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .psm-route { stroke-dasharray: none; animation: none; } }

        /* Weather animations */
        @keyframes psm-cloud-drift { 0%,100% { transform: translateX(-2px); } 50% { transform: translateX(2px); } }
        @keyframes psm-rain-fall   { 0% { transform: translateY(-2px); opacity: 0.4 } 50% { opacity: 1 } 100% { transform: translateY(3px); opacity: 0.4 } }
        @keyframes psm-storm-flash { 0%,92%,100% { opacity: 1 } 94% { opacity: 0.35 } 96% { opacity: 1 } }
        @keyframes psm-sun-spin    { from { transform: rotate(0) } to { transform: rotate(360deg) } }
        .psm-wx-clear  { animation: psm-sun-spin 18s linear infinite; }
        .psm-wx-cloudy { animation: psm-cloud-drift 6s ease-in-out infinite; }
        .psm-wx-rain   { animation: psm-rain-fall 1.6s ease-in-out infinite; }
        .psm-wx-storm  { animation: psm-storm-flash 3.6s ease-in-out infinite; }

        /* Qibla compass */
        .psm-compass-ring {
          background:
            conic-gradient(from 0deg,
              rgba(52,211,153,0.55), rgba(245,200,99,0.35), rgba(52,211,153,0.55));
          padding: 2px; border-radius: 9999px;
        }
        .psm-compass-face {
          background: radial-gradient(circle at 50% 30%, rgba(16,185,129,0.12), rgba(0,0,0,0.7) 70%);
          border-radius: 9999px;
        }
        .psm-kaaba-glow {
          box-shadow: 0 0 14px 3px rgba(245,200,99,0.55), 0 0 0 1px rgba(245,200,99,0.6);
        }
        @keyframes psm-kaaba-breathe {
          0%,100% { opacity: 0.85; transform: scale(1) }
          50%     { opacity: 1;    transform: scale(1.08) }
        }
        .psm-kaaba-breathe { animation: psm-kaaba-breathe 2.6s ease-in-out infinite; }
        .psm-arrow { transition: transform 280ms cubic-bezier(0.22,1,0.36,1); transform-origin: 50% 75%; }

        /* Prayer breathing pulse near time */
        @keyframes psm-prayer-pulse {
          0%,100% { box-shadow: 0 0 0 0 rgba(245,200,99,0.0), inset 0 0 0 1px rgba(245,200,99,0.25); }
          50%     { box-shadow: 0 0 22px 0 rgba(245,200,99,0.35), inset 0 0 0 1px rgba(245,200,99,0.5); }
        }
        .psm-prayer-pulse { animation: psm-prayer-pulse 3.2s ease-in-out infinite; }

        /* Comfort meter */
        .psm-meter-track { background: linear-gradient(90deg, rgba(244,63,94,0.45), rgba(245,200,99,0.45), rgba(52,211,153,0.55)); }
      `}</style>

      {/* Map shell — strictly isolated stacking context so map HUD never bleeds over sticky CTA (z-30) or BottomNav (z-40) */}
      <div
        className="psm-shell relative isolate z-0 w-full overflow-hidden rounded-3xl border border-border bg-card"
        style={{ height, minHeight: 300 }}
        data-tile-status={tileStatus}
      >
        {hasVenueCoords && typeof window !== "undefined" && !webglFailed && hasWebGLSupport() ? (
          <IlwirLuxuryMap
            lat={lat as number}
            lng={lng as number}
            title={title}
            sport={(props as { sport?: string | null }).sport ?? null}
            userLat={qiblaGpsPos?.lat ?? null}
            userLng={qiblaGpsPos?.lng ?? null}
            routeCoords={
              route?.coords
                ? route.coords.map(([rlat, rlng]) => [rlng, rlat] as [number, number])
                : null
            }
            prayerPins={mosques.map((m) => ({
              name: m.name,
              lat: m.lat,
              lng: m.lng,
              distance_m: Math.round((m.km ?? 0) * 1000),
              kind: (m as any).kind,
              level: (m as any).level ?? null,
              osm_url: m.osm_url,
            }))}
            showPrayerPins={showMosques}
            onLoad={() => setTileStatus("ready")}
            onFallback={() => setWebglFailed(true)}
          />
        ) : (
          <div
            ref={ref}
            className={"ilwir-dark-map ilwir-map-provider-" + tileProvider}
            style={{ height: "100%", width: "100%" }}
            role="region"
            aria-label={`Live map for ${title}`}
          />
        )}

        {/* Attribution sits immediately under the map, instead of covering an active marker. */}

        {/* Loading pill — appears while nearby mosques & suraus are being fetched */}
        {hasVenueCoords && mosquesLoading && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute left-3 bottom-3 z-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/65 px-3 py-1.5 text-[11px] font-medium text-mist backdrop-blur-md"
          >
            <span
              aria-hidden
              className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-gold/40 border-t-gold"
            />
            <span>Loading nearby mosques &amp; suraus…</span>
          </div>
        )}

        {/* Keep a usable map-side way to find a mosque during a directory outage.
            A Google search is not a verified nearest mosque or map pin. */}
        {hasVenueCoords && mosquesError && mosques.length === 0 && nearbyMosquesSearchUrl(lat, lng) && (
          <a
            href={nearbyMosquesSearchUrl(lat, lng) as string}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Search mosques and suraus near the venue on Google Maps; results are not verified by ILWIR"
            data-testid="psm-map-mosque-search"
            className="pointer-events-auto absolute bottom-3 left-3 z-10 inline-flex min-h-11 items-center gap-2 rounded-full border border-amber-300/70 bg-[#101b1d]/95 px-3 py-2 text-[11px] font-semibold text-amber-100 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Find mosques · Google Maps
          </a>
        )}

        {/* Screen-reader-only status for mosque layer state */}
        <span className="sr-only" role="status" aria-live="polite">
          {mosquesStatus}
        </span>

        {/* Top-right chips */}
        <div className="pointer-events-none absolute right-3 top-14 z-10 flex max-w-[calc(100%_-_1.5rem)] flex-col items-end gap-2">
          {current && wxKind && (
            <div
              className={`hidden pointer-events-auto items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-xl ${t.chip}`}
            >
              <span className={wxAnimClass}>
                <WeatherGlyph kind={wxKind} className="" />
              </span>
              <span>{current.temp}°</span>
              <span className="opacity-70">· {wxLabel}</span>
              <span className="opacity-70" data-weather-observed-at={current.observedAt}>
                · as of{" "}
                {new Date(current.observedAt).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
            </div>
          )}
          {current && (
            <div className="hidden pointer-events-auto items-center gap-2 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] text-mist backdrop-blur-xl">
              <span className="inline-flex items-center gap-1">
                <Thermometer className="h-3 w-3 text-emerald-glow/80" />
                feels {current.feels}°
              </span>
              <span className="h-3 w-px bg-white/15" />
              <span className="inline-flex items-center gap-1">
                <Droplets className="h-3 w-3 text-emerald-glow/80" />
                {current.humidity}%
              </span>
            </div>
          )}
          {current && (
            <div className="hidden pointer-events-auto items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] text-mist backdrop-blur-xl">
              <Wind className="h-3 w-3 text-emerald-glow/80" />
              <span>{current.wind} km/h</span>
            </div>
          )}
          {sunsetHint && (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-[#12191b]/95 px-3 py-1.5 text-[11px] font-bold text-amber-100 shadow-[0_2px_12px_rgba(0,0,0,0.7)] backdrop-blur-xl">
              <Sunset className="h-3 w-3" />
              <span>{sunsetHint}</span>
            </div>
          )}
          {route && routedSummary(route.distanceM, route.durationS) && (
            <div
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-black/60 px-3 py-1 text-[11px] font-semibold text-emerald-glow"
              data-testid="psm-routed"
              title="Road route from your location (Mapbox Directions)"
            >
              <Navigation className="h-3 w-3" aria-hidden />
              <span>{routedSummary(route.distanceM, route.durationS)}</span>
              <span className="opacity-70">· routed</span>
            </div>
          )}
          {dist != null && !route && (
            <div
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-semibold text-gold backdrop-blur-xl"
              title="Straight-line distance from your location"
            >
              <Navigation className="h-3 w-3" />
              <span>{dist.toFixed(1)} km</span>
              <span className="opacity-70">· straight-line</span>
            </div>
          )}
          {props.joinsLocked ? (
            <div
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-[11px] font-semibold text-rose-100 backdrop-blur-xl"
              title="Joins are locked for this session"
              aria-label="Session joins locked"
            >
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-300" />
              <span>LOCKED</span>
            </div>
          ) : null}
        </div>

        {/* Tile failure / timeout — never leave a blank black box. */}
        {tileStatus === "failed" && (
          <div
            role="status"
            data-testid="psm-tile-fallback"
            className="absolute inset-0 z-20 grid place-items-center bg-card p-5 text-center"
          >
            <div className="max-w-xs">
              <MapPin className="mx-auto h-6 w-6 text-gold" aria-hidden />
              <p className="mt-2 text-sm font-semibold text-pearl">Map couldn't load right now</p>
              <p className="mt-1 text-[12px] leading-relaxed text-mist">
                {venueName ?? title}
                {venueAddress ? ` · ${venueAddress}` : ""}
              </p>
              {directionsHref && (
                <a
                  href={directionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-gold/40 px-4 text-[12px] font-bold text-gold"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  Open in Google Maps
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mosque & Surau layer toggle sits BELOW the map, next to the attribution,
          so it never covers the route, the venue pin or the "You" beacon. */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {hasVenueCoords && !mosquesLoading && mosques.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setShowMosques((v) => {
                const next = !v;
                setMosquesStatus(
                  next
                    ? `Showing ${mosques.length} mosque & surau marker${mosques.length === 1 ? "" : "s"}.`
                    : "Mosque & surau markers hidden.",
                );
                return next;
              });
            }}
            role="switch"
            aria-checked={showMosques}
            aria-label={
              showMosques
                ? `Hide ${mosques.length} nearby mosque and surau markers`
                : `Show ${mosques.length} nearby mosque and surau markers`
            }
            title={showMosques ? "Hide prayer space markers" : "Show prayer space markers"}
            className={`pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] backdrop-blur-md transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-black ${
              showMosques
                ? "border-gold/40 bg-gold/15 text-gold"
                : "border-white/15 bg-black/50 text-mist"
            }`}
          >
            <MoonStar className="h-3 w-3" aria-hidden />
            <span>{showMosques ? "Surau & Mosques on" : "Surau & Mosques off"}</span>
          </button>
        )}
        <div data-testid="map-attribution" className="ms-auto flex flex-wrap items-center justify-end gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-foreground">
        {tileProvider === "mapbox" && <span>© Mapbox ·</span>}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 text-emerald-700 hover:text-emerald-900 dark:text-emerald-glow dark:hover:text-pearl"
        >
          © OpenStreetMap contributors
        </a>
        {tileProvider === "carto-dark" && (
          <>
            <span>· © CARTO</span>
            <span data-testid="basic-map-label" className="rounded bg-muted px-1 font-semibold">Basic map</span>
          </>
        )}
        </div>
      </div>
      {/* Weather belongs BELOW the map, never across player route / venue pins.
          The values retain the provider's observed-at timestamp. */}
      {current && (
        <div
          data-testid="map-weather-summary"
          className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-emerald-600/30 bg-card px-3.5 py-3 text-xs font-medium leading-relaxed text-foreground shadow-sm dark:border-emerald-core/35 dark:bg-[#0b1716] dark:text-pearl dark:shadow-[0_8px_22px_rgba(0,0,0,0.25)]"
          role="group"
          aria-label="Weather at session venue"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-glow">
            {wxKind && <WeatherGlyph kind={wxKind} className="" />}
            {current.temp}° {wxLabel}
          </span>
          <span>Feels {current.feels}°</span>
          <span>Humidity {current.humidity}%</span>
          <span>Wind {current.wind} km/h</span>
          {current.windDirection !== null && (
            <span
              data-testid="wind-direction"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-500/10 px-2 py-1 text-emerald-800 dark:border-emerald-core/25 dark:bg-emerald-core/10 dark:text-emerald-glow"
              aria-label={`Wind from ${windCardinal(current.windDirection)} (${Math.round(current.windDirection)} degrees)`}
              title="Wind direction shows where the wind comes from"
            >
              <span aria-hidden="true" className="inline-block motion-safe:transition-transform motion-safe:duration-500" style={{ transform: `rotate(${current.windDirection}deg)` }}>↑</span>
              from {windCardinal(current.windDirection)}
            </span>
          )}
          <span className="w-full text-[11px] text-muted-foreground sm:w-auto dark:text-pearl/85" data-weather-observed-at={current.observedAt}>
            Observed at {new Date(current.observedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </span>
        </div>
      )}

      {/* Venue card — sits BELOW the map so it never hides the venue pin. */}
      <div className="mt-3 rounded-2xl border border-border bg-card/80 p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
              <Flame className="h-3 w-3" />
              <span>Live venue</span>
              {playFormat && (
                <span className="rounded-full bg-emerald-core/15 px-2 py-0.5 text-[9px] text-emerald-glow">
                  {playFormat}
                </span>
              )}
            </div>
            <div className="mt-1 truncate text-sm font-semibold text-pearl">
              {venueName ?? title}
            </div>
            {venueAddress && (
              <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-mist">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{venueAddress}</span>
              </div>
            )}
            {risk && (
              <p
                className={`mt-2 flex items-start gap-1.5 rounded-2xl border px-2.5 py-1.5 text-[10px] font-medium ${t.chip}`}
              >
                {riskTone === "storm" ? (
                  <ShieldAlert className="mt-px h-3 w-3 shrink-0" />
                ) : riskTone === "moderate" ? (
                  <CloudRain className="mt-px h-3 w-3 shrink-0" />
                ) : (
                  <ShieldCheck className="mt-px h-3 w-3 shrink-0" />
                )}
                {/* Chips must never truncate (DESIGN.md) — this one carries a full
                      weather sentence, so it wraps inside the pill instead. */}
                <span className="min-w-0 whitespace-normal break-words leading-snug">
                  {risk.message}
                </span>
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col gap-1.5">
            {directionsHref ? (
              <a
                href={directionsHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open directions to ${venueName ?? title} in Google Maps (opens in new tab)`}
                className="inline-flex min-h-11 items-center gap-1 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-3 py-1.5 text-[11px] font-bold text-black shadow-lg shadow-emerald-core/30 active:scale-95"
              >
                <Navigation className="h-3 w-3" />
                Navigate
              </a>
            ) : (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-mist"
                title={VENUE_DIRECTIONS_UNAVAILABLE_COPY}
              >
                <Navigation className="h-3 w-3" />
                Directions unavailable
              </span>
            )}
          </div>
        </div>
        {isHost && dist != null && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-core/20 bg-emerald-core/5 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-glow" />
            Active roster · {joinedCount ?? "—"}/{capacity}
          </div>
        )}
      </div>

      {/* ─── Outdoor Session Intelligence ─── */}
      {!risk && wxStatus === "loading" && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-white/10 bg-card/60 p-3.5">
          <span className="grid h-7 w-7 place-items-center rounded-full border border-emerald-core/30 bg-emerald-core/10">
            <DiamondIcon className="h-3.5 w-3.5 animate-pulse text-emerald-glow" />
          </span>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
              Forecast window
            </div>
            <div className="text-[12px] font-semibold text-pearl/90">Fetching forecast…</div>
          </div>
        </div>
      )}
      {!risk && wxStatus === "error" && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-3.5">
          <span className="grid h-7 w-7 place-items-center rounded-full border border-amber-400/30 bg-amber-400/10">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
          </span>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
              Forecast window
            </div>
            <div className="text-[12px] font-semibold text-pearl/90">
              Weather forecast unavailable
            </div>
            {!embedded && (
              <button
                type="button"
                onClick={() => setWxAttempt((attempt) => attempt + 1)}
                aria-label="Retry weather"
                className="min-h-11 text-[10.5px] text-mist underline"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      )}
      {!risk && wxStatus === "ready" && inWindow && (
        <p className="mt-3 text-xs text-mist">Forecast unavailable for this session time.</p>
      )}
      {showOutdoorIntel && risk && (
        <div
          className={`mt-3 overflow-hidden rounded-2xl border ${t.ring} bg-gradient-to-br from-black/40 via-card to-card p-3.5 shadow-[0_20px_50px_-30px_rgba(16,185,129,0.4)]`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`grid h-7 w-7 place-items-center rounded-full ${t.chip} border ${wxAnimClass}`}
              >
                {wxKind ? (
                  <WeatherGlyph kind={wxKind} className="h-3.5 w-3.5" />
                ) : (
                  <DiamondIcon className="h-3.5 w-3.5" />
                )}
              </span>
              <div>
                <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
                  Forecast window
                </div>
                <div className={`text-[12px] font-semibold ${t.text}`}>
                  {risk.badge.toUpperCase()}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${t.dot} ${riskTone === "storm" ? "animate-pulse" : ""}`}
              />
              <span className="text-[10px] uppercase tracking-[0.18em] text-mist">
                {risk.tone === "ideal"
                  ? "Forecast"
                  : risk.tone === "low"
                    ? "Low risk"
                    : risk.tone === "moderate"
                      ? "Caution"
                      : "Risk"}
              </span>
            </div>
          </div>

          <p className="mt-2.5 text-[12.5px] leading-relaxed text-pearl">{risk.message}</p>
          {venueRain ? (
            <div className="mt-3 rounded-xl border border-sky-200/20 bg-sky-300/[0.05] px-3 py-2.5" data-testid="session-venue-rain-meter" aria-label={`${venueRain.label} rain forecast`}>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-sky-100"><CloudRain className="h-4 w-4" aria-hidden />{venueRain.kind === "match" ? "During outdoor session" : "Before indoor arrival"}</span>
                <span className="font-black tabular-nums text-sky-50">{venueRain.peakHourlyPercent}%</span>
              </div>
              <div role="meter" aria-label="Peak hourly chance of rain near venue" aria-valuemin={0} aria-valuemax={100} aria-valuenow={venueRain.peakHourlyPercent} className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-slate-600/40 shadow-[inset_0_2px_3px_rgba(0,0,0,0.55)]">
                <div className="h-full rounded-full bg-gradient-to-b from-sky-200 via-sky-400 to-blue-700 shadow-[inset_0_1px_1px_rgba(255,255,255,0.6),0_0_12px_rgba(56,189,248,0.45)] motion-safe:transition-[width] motion-safe:duration-700" style={{ width: `${venueRain.peakHourlyPercent}%` }} />
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-slate-300">
                Peak hourly chance near this venue • Open-Meteo. Samples: {new Date(venueRain.firstSampleIso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}–{new Date(venueRain.lastSampleIso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.
                {venueRain.kind === "arrival" ? " This is the venue approach window, not a personal driving-route forecast." : " Actual conditions may change."}
              </p>
            </div>
          ) : (
            <p className="mt-2 text-[10px] text-mist">Rain probability unavailable for the scheduled {outdoor ? "playing" : "arrival"} window.</p>
          )}

          {/* Comfort meter */}
          <div className="mt-3">
            <div className="flex items-center justify-between text-[10px] text-mist">
              <span className="uppercase tracking-[0.18em]">Session comfort</span>
              <span className="font-semibold text-pearl">{risk.comfort}/100</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
              <div
                className="psm-meter-track h-full rounded-full transition-all duration-700"
                style={{ width: `${risk.comfort}%` }}
              />
            </div>
          </div>

          {/* Stat chips */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {risk.rainPct != null && (
              <IntelChip
                icon={<CloudRain className="h-3 w-3" />}
                label={`${risk.rainPct}% rain`}
                tone={risk.rainPct >= 60 ? "rose" : risk.rainPct >= 30 ? "amber" : "emerald"}
              />
            )}
            {risk.hasStorm && (
              <IntelChip
                icon={<CloudLightning className="h-3 w-3" />}
                label="Storm possible"
                tone="rose"
              />
            )}
            {risk.feels != null && (
              <IntelChip
                icon={<Thermometer className="h-3 w-3" />}
                label={`feels ${risk.feels}°`}
                tone="emerald"
              />
            )}
            {risk.maxWind != null && risk.maxWind >= 15 && (
              <IntelChip
                icon={<Wind className="h-3 w-3" />}
                label={`${risk.maxWind} km/h wind`}
                tone={risk.maxWind >= 35 ? "amber" : "emerald"}
              />
            )}
            {risk.maxUv != null && risk.maxUv >= 6 && (
              <IntelChip
                icon={<Sun className="h-3 w-3" />}
                label={`UV ${risk.maxUv}`}
                tone={risk.maxUv >= 8 ? "amber" : "emerald"}
              />
            )}
            {current && current.humidity >= 70 && (
              <IntelChip
                icon={<Droplets className="h-3 w-3" />}
                label={`humid ${current.humidity}%`}
                tone="amber"
              />
            )}
          </div>
          <p className="mt-2 text-[10px] italic text-mist/80">
            Forecast is probabilistic — conditions may change closer to the session.
          </p>

          {!sessionEnded && isHost && (risk.tone === "moderate" || risk.tone === "storm") && (
            <button
              type="button"
              onClick={sendAlert}
              disabled={alerting}
              className={`mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] transition active:scale-[0.98] disabled:opacity-60 ${t.chip}`}
            >
              <BellRing className="h-3.5 w-3.5" />
              {alerting ? "Sending…" : "Warn players about weather"}
            </button>
          )}
        </div>
      )}

      {/* ─── Deen strip: Mosque · Qibla compass ─── */}
      {/* Prayer chip removed — PrayerContextPanel on the detail page is the
          single prayer surface (avoids duplicate "next prayer" display). */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {/* Mosque — the three closest, each with its own Navigate action.
            The card used to be one link to the single nearest masjid, which
            hid the other options a visitor can actually walk to. */}
        {mosque && (
          <div className="rounded-2xl border border-gold/20 bg-gradient-to-br from-gold/10 to-transparent p-3">
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-gold">
              <MoonStar className="h-3 w-3" />
              Nearest masjids
            </div>
            <ul className="mt-1.5 space-y-1.5">
              {(mosques.length ? mosques.slice(0, 3) : [mosque]).map((m, index) => {
                const href =
                  buildVenueDirectionsUrl({
                    latitude: m.lat,
                    longitude: m.lng,
                    venueName: m.name,
                  }) ?? "#";
                const distance =
                  m.km < 1 ? tr("pp.d.m", { n: Math.round(m.km * 1000) }) : tr("pp.d.km", { n: m.km.toFixed(1) });
                return (
                  <li
                    key={`${m.lat}:${m.lng}:${m.name}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold text-pearl">
                        {m.name}
                      </div>
                      <div className="text-[11px] text-mist">
                        {distance}
                        {index === 0 ? " · nearest" : ""}
                      </div>
                    </div>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Navigate to ${m.name}`}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-gold/30 px-2.5 text-[11px] font-semibold text-gold transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                    >
                      <Navigation className="h-3 w-3" aria-hidden />
                      Navigate
                    </a>
                  </li>
                );
              })}
            </ul>
            {mosquesStaleSince && (
              <p className="mt-1.5 text-[10px] text-mist" data-testid="psm-mosque-saved">
                Saved list from{" "}
                {new Date(mosquesStaleSince).toLocaleDateString([], {
                  day: "numeric",
                  month: "short",
                })}{" "}
                — live directory is offline.
              </p>
            )}
            <p className="mt-1.5 text-[9px] text-mist">Data © OpenStreetMap contributors</p>
          </div>
        )}
        {!sessionEnded && !mosque && (
          <div className="rounded-2xl border border-white/5 bg-black/30 p-3 text-[11px] text-mist">
            {mosquesLoading ? (
              "Loading nearby mosques…"
            ) : mosquesError ? (
              <>
                <p>
                  Our mosque directory isn't responding right now. You can still search Google Maps
                  for mosques near this venue.
                </p>
                {nearbyMosquesSearchUrl(lat, lng) && (
                  <a
                    href={nearbyMosquesSearchUrl(lat, lng) as string}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="psm-mosque-google-fallback"
                    className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-gold/30 px-3 text-[11px] font-semibold text-gold"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden />
                    Search nearby mosques on Google Maps
                  </a>
                )}
                {!embedded && (
                  <button
                    type="button"
                    onClick={() => setMosquesAttempt((n) => n + 1)}
                    aria-label="Retry mosque lookup"
                    className="min-h-11 underline"
                  >
                    Retry
                  </button>
                )}
              </>
            ) : (
              "No mosque markers available yet."
            )}
          </div>
        )}

        {/* Qibla compass — great-circle initial bearing from venue → Kaaba
            (φ1=venue lat, φ2=Mecca lat, Δλ=Mecca lng − venue lng).
            Formula is exact; device compass may still be approximate.  */}
        <div
          className="rounded-2xl border border-emerald-core/20 bg-gradient-to-br from-black/40 to-black/10 p-3"
          aria-label={
            `Qibla direction approximately ${qiblaRound} degrees from true north, ${cardinal}` +
            (qiblaFromGps ? ", from your current location" : ", from session venue")
          }
          role="group"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
              <Compass className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate">Qibla</span>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <LuxuryQiblaCompass
              bearingDeg={qiblaRound}
              cardinal={cardinal}
              headingDeg={heading}
              mode={compassMode}
              approximate={
                !orientReady ||
                (qiblaFromGps && (qiblaGpsAccuracy == null || qiblaGpsAccuracy > 20))
              }
              origin={qiblaFromGps ? "gps" : "venue"}
              accuracyM={qiblaGpsAccuracy}
              onEnableLive={enableCompass}
              onUseMyLocation={() => setQiblaConfirmOpen(true)}
              compassEnabled={orientReady}
              liveNeedsGesture={compassSupport === "needs-gesture"}
              locationDenied={qiblaGpsStatus === "denied"}
            />

            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-semibold text-pearl" aria-live="polite">
                {guidance}
              </div>
              <div className="mt-0.5 text-[10.5px] text-mist">
                {heading != null
                  ? `Bearing ${qiblaRound}° · phone heading ${Math.round(heading)}°`
                  : `${qiblaRound}° from true north · ${cardinal}`}
              </div>
              <div className="mt-0.5 break-words text-[10.5px] leading-snug text-mist/80">
                <span className="whitespace-nowrap">{qiblaDMS}</span>
                <span aria-hidden> · </span>
                <span className="whitespace-nowrap">
                  {Math.round(kaabaKm).toLocaleString()} km to the Kaaba
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  key={qiblaFromGps ? "src-gps" : "src-venue"}
                  className={`animate-fade-in rounded-full border px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider transition-colors duration-300 ${
                    qiblaFromGps
                      ? "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow"
                      : "border-mist/30 bg-mist/10 text-mist"
                  }`}
                  aria-live="polite"
                >
                  {qiblaFromGps ? "From your current location" : "From session venue"}
                </span>
                {!qiblaFromGps &&
                  qiblaGpsStatus !== "unsupported" &&
                  compassSupport === "needs-gesture" && (
                    <button
                      type="button"
                      onClick={() => setQiblaConfirmOpen(true)}
                      disabled={qiblaGpsStatus === "requesting"}
                      aria-label="Use my current location for Qibla direction — opens a permission confirmation"
                      aria-haspopup="dialog"
                      className="min-h-11 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2 py-[2px] text-[9.5px] font-bold uppercase tracking-wider text-emerald-glow focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:opacity-60"
                    >
                      {qiblaGpsStatus === "requesting" ? "Locating…" : "Use my location"}
                    </button>
                  )}

                {qiblaFromGps && (
                  <button
                    type="button"
                    onClick={() => {
                      setQiblaGpsPos(null);
                      setQiblaGpsStatus("idle");
                    }}
                    aria-label="Use session venue coordinates for Qibla instead"
                    className="min-h-11 rounded-full border border-mist/30 bg-transparent px-2 py-[2px] text-[9.5px] font-bold uppercase tracking-wider text-mist focus:outline-none focus-visible:ring-2 focus-visible:ring-mist focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                  >
                    Use venue
                  </button>
                )}
              </div>
              {qiblaGpsStatus === "denied" && (
                <div className="mt-1 text-[10px] leading-snug text-amber-100/80">
                  Location permission denied — showing approximate Qibla from the session venue
                  instead.
                </div>
              )}
              {qiblaGpsStatus === "requesting" && (
                <div className="mt-1 text-[10px] leading-snug text-mist/80" aria-live="polite">
                  Finding your location — showing approximate Qibla from the session venue
                  meanwhile.
                </div>
              )}
              {qiblaFromGps &&
                qiblaGpsAccuracy != null &&
                (() => {
                  // Tiers tuned to real-world phone GPS:
                  //   ≤20 m  — clear-sky outdoor fix → precise
                  //   ≤75 m  — typical urban / partial-sky fix → approximate
                  //   >75 m  — indoor / wifi-only fix → low accuracy
                  const tier =
                    qiblaGpsAccuracy <= 20 ? "high" : qiblaGpsAccuracy <= 75 ? "med" : "low";
                  // Meter: 100% at 0 m, ~50% at 75 m, floor at 6% by 300 m.
                  const pct = Math.max(
                    6,
                    Math.min(100, Math.round(100 - Math.min(qiblaGpsAccuracy, 300) / 3)),
                  );
                  const color =
                    tier === "high"
                      ? "bg-emerald-glow"
                      : tier === "med"
                        ? "bg-amber-300"
                        : "bg-rose-400";
                  const label =
                    tier === "high"
                      ? "Precise bearing"
                      : tier === "med"
                        ? "Approximate direction"
                        : "Low accuracy — move to open sky";

                  return (
                    <div
                      className="mt-1"
                      role="group"
                      aria-label={`GPS accuracy ${Math.round(qiblaGpsAccuracy)} meters — ${label}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] leading-snug text-mist/80">
                        <span className="whitespace-nowrap">
                          Accuracy ±{Math.round(qiblaGpsAccuracy)} m
                        </span>
                        <span className="whitespace-nowrap font-semibold text-mist">{label}</span>
                      </div>
                      <div
                        className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-mist/15"
                        aria-hidden
                      >
                        <div
                          className={`h-full ${color} transition-[width] duration-500 ease-out`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

              {!orientReady && (
                <div className="mt-1 text-[10px] leading-snug text-mist/80">
                  {compassStatus === "denied"
                    ? `Live compass permission denied — face ${cardinal}. Re-enable it in your browser settings.`
                    : compassStatus === "unsupported"
                      ? `Your device has no compass — face ${cardinal}.`
                      : compassStatus === "unavailable"
                        ? `No compass reading — face ${cardinal}. Move away from magnets or metal.`
                        : `Face ${cardinal}.`}
                </div>
              )}
              <p className="mt-1 text-[10px] leading-snug text-mist">
                {qiblaFromGps
                  ? "Uses your device GPS on this page only for Qibla direction — nothing is uploaded."
                  : "Uses the session venue's coordinates. Tap “Use my location” to confirm using your device GPS — read on this page only, nothing uploaded."}
              </p>

              {hasVenueCoords && !(sessionEnded && mosques.length === 0) && (
                <a
                  href="#session-map"
                  aria-label={
                    mosquesLoading
                      ? "Scroll to the session map while nearby mosques load"
                      : mosquesError
                        ? "Scroll to the session map — mosque directory unavailable"
                        : mosques.length > 0
                          ? `Scroll to the session map to see ${mosques.length} nearby mosque markers`
                          : "Scroll to the session map — no mosque markers available yet"
                  }
                  className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-semibold text-gold underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                >
                  <MoonStar className="h-3 w-3" aria-hidden />
                  {mosquesLoading
                    ? "Loading nearby mosques — see on map"
                    : mosquesError
                      ? "Mosque directory unavailable — open map"
                      : mosques.length > 0
                        ? `See ${mosques.length} nearby mosque${mosques.length === 1 ? "" : "s"} on the map`
                        : "No nearby mosque markers yet — open the map"}
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {qiblaConfirmOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-4 backdrop-blur-md sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qibla-perm-title"
          aria-describedby="qibla-perm-desc"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQiblaConfirmOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-emerald-core/30 bg-gradient-to-br from-black/95 to-black/80 p-4 shadow-2xl">
            <h3
              id="qibla-perm-title"
              className="text-[13px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
            >
              Use your location for Qibla?
            </h3>
            <p id="qibla-perm-desc" className="mt-2 text-[12px] leading-relaxed text-pearl/90">
              Your browser will ask for location permission. Coordinates are read on this page only
              to compute the Qibla bearing from where you are — nothing is uploaded or stored.
            </p>
            <ul className="mt-2 space-y-1 text-[11px] leading-snug text-mist">
              <li>• We never poll GPS in the background.</li>
              <li>• You can switch back to the venue-based Qibla anytime.</li>
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQiblaConfirmOpen(false)}
                className="min-h-11 rounded-full border border-mist/30 bg-transparent px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-mist focus:outline-none focus-visible:ring-2 focus-visible:ring-mist"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={() => {
                  setQiblaConfirmOpen(false);
                  requestQiblaGps();
                }}
                className="min-h-11 rounded-full border border-emerald-core/40 bg-emerald-core/20 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-glow focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                Allow location
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function IntelChip({
  icon,
  label,
  tone = "emerald",
}: {
  icon: React.ReactNode;
  label: string;
  tone?: "emerald" | "amber" | "rose";
}) {
  const cls =
    tone === "rose"
      ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
      : tone === "amber"
        ? "border-amber-300/35 bg-amber-300/10 text-amber-100"
        : "border-emerald-core/30 bg-emerald-core/10 text-emerald-glow";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}
    >
      {icon}
      {label}
    </span>
  );
}
