import { useEffect, useMemo, useRef, useState } from "react";
import {
  attachResizeListeners,
  createInvalidator,
  installModalLock,
} from "@/lib/leaflet-resize";
import {
  Navigation,
  ExternalLink,
  CloudSun,
  Compass,
  MoonStar,
  Sparkles,
  Wind,
  Flame,
  MapPin,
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
  playFormat?: string | null;
  joinedCount?: number;
  capacity?: number;
  isHost?: boolean;
  height?: number;
};

const MECCA = { lat: 21.4225, lng: 39.8262 };

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function qiblaBearing(from: { lat: number; lng: number }) {
  const φ1 = (from.lat * Math.PI) / 180;
  const φ2 = (MECCA.lat * Math.PI) / 180;
  const Δλ = ((MECCA.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) -
    Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function weatherLabel(code: number): { label: string; icon: string } {
  if ([0].includes(code)) return { label: "Clear", icon: "☀" };
  if ([1, 2].includes(code)) return { label: "Mostly clear", icon: "🌤" };
  if ([3].includes(code)) return { label: "Cloudy", icon: "☁" };
  if ([45, 48].includes(code)) return { label: "Foggy", icon: "🌫" };
  if (code >= 51 && code <= 67) return { label: "Drizzle", icon: "🌦" };
  if (code >= 71 && code <= 77) return { label: "Snow", icon: "🌨" };
  if (code >= 80 && code <= 82) return { label: "Showers", icon: "🌧" };
  if (code >= 95) return { label: "Storm", icon: "⛈" };
  return { label: "Calm", icon: "✨" };
}

function vibeLine(sport: string | null | undefined, hour: number, temp: number | null, joined: number, cap: number) {
  const s = (sport ?? "session").toLowerCase();
  const fill = cap > 0 ? joined / cap : 0;
  const evening = hour >= 17 && hour <= 21;
  const night = hour >= 21 || hour < 5;
  const morning = hour >= 5 && hour < 11;
  if (fill >= 0.85) return `Packed ${s} energy — strong turnout tonight.`;
  if (evening) return `High energy ${s} spot tonight.`;
  if (night) return `Floodlights up — late-night ${s} vibes.`;
  if (morning) return `Crisp morning ${s} — perfect tempo.`;
  if (temp != null && temp <= 22) return `Cool conditions for a clean ${s} session.`;
  return `Competitive ${s} atmosphere brewing.`;
}

function pulseIconHTML() {
  // Inline SVG-free marker: glowing emerald + gold ring, pulsing halo
  return `
  <div class="psm-marker">
    <span class="psm-pulse psm-pulse-1"></span>
    <span class="psm-pulse psm-pulse-2"></span>
    <span class="psm-core"></span>
  </div>`;
}

function nextPrayer(timings: Record<string, string> | null) {
  if (!timings) return null;
  const order: Array<keyof typeof timings> = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as any;
  const now = new Date();
  for (const name of order) {
    const t = timings[name as string];
    if (!t) continue;
    const [h, m] = t.split(":").map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    if (d.getTime() > now.getTime()) {
      const mins = Math.round((d.getTime() - now.getTime()) / 60000);
      return { name: String(name), at: t, mins };
    }
  }
  return { name: "Fajr", at: timings["Fajr"] ?? "", mins: null as number | null };
}

export function PremiumSessionMap(props: Props) {
  const {
    lat,
    lng,
    title,
    venueName,
    venueAddress,
    sport,
    startAt,
    playFormat,
    joinedCount = 0,
    capacity = 0,
    isHost = false,
    height = 320,
  } = props;

  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);

  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [weather, setWeather] = useState<{ temp: number; code: number; wind: number } | null>(null);
  const [prayer, setPrayer] = useState<{ name: string; at: string; mins: number | null } | null>(null);
  const [mosque, setMosque] = useState<{ name: string; lat: number; lng: number; km: number } | null>(null);

  // Lazy-mount map
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      if (!ref.current) return;
      const L = (await import("leaflet")).default;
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
        // Dark premium tiles (Carto)
        L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
          { maxZoom: 19, subdomains: "abcd" },
        ).addTo(mapRef.current);

        const icon = L.divIcon({
          className: "psm-divicon",
          html: pulseIconHTML(),
          iconSize: [56, 56],
          iconAnchor: [28, 28],
        });
        L.marker([lat, lng], { icon }).addTo(mapRef.current);

        // Double tap focus
        mapRef.current.on("dblclick", () => mapRef.current?.flyTo([lat, lng], 16, { duration: 0.8 }));
      }
      const invalidate = createInvalidator(() => mapRef.current);
      const detachResize = attachResizeListeners(ref.current, invalidate);
      const detachLock = installModalLock(() => mapRef.current);
      cleanup = () => {
        detachResize();
        detachLock();
        mapRef.current?.remove();
        mapRef.current = null;
      };
    })();
    return () => {
      cancelled = true;
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng]);

  // Geolocation (silent failure)
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 5000 },
    );
  }, []);

  // Weather via Open-Meteo
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const r = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`,
          { signal: ctrl.signal },
        );
        if (!r.ok) return;
        const j = await r.json();
        setWeather({
          temp: Math.round(j.current?.temperature_2m ?? 0),
          code: Number(j.current?.weather_code ?? 0),
          wind: Math.round(j.current?.wind_speed_10m ?? 0),
        });
      } catch { /* silent */ }
    })();
    return () => ctrl.abort();
  }, [lat, lng]);

  // Prayer times via Aladhan
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const d = new Date();
        const dd = `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
        const r = await fetch(
          `https://api.aladhan.com/v1/timings/${dd}?latitude=${lat}&longitude=${lng}&method=2`,
          { signal: ctrl.signal },
        );
        if (!r.ok) return;
        const j = await r.json();
        setPrayer(nextPrayer(j?.data?.timings ?? null));
      } catch { /* silent */ }
    })();
    return () => ctrl.abort();
  }, [lat, lng]);

  // Nearest mosque via Overpass (best-effort)
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const radius = 5000;
        const query = `[out:json][timeout:8];(node["amenity"="place_of_worship"]["religion"="muslim"](around:${radius},${lat},${lng}););out 8;`;
        const r = await fetch("https://overpass-api.de/api/interpreter", {
          method: "POST",
          body: query,
          signal: ctrl.signal,
        });
        if (!r.ok) return;
        const j = await r.json();
        const items: any[] = j?.elements ?? [];
        if (!items.length) return;
        const ranked = items
          .map((it) => ({
            name: it.tags?.name ?? "Local mosque",
            lat: it.lat,
            lng: it.lon,
            km: haversineKm({ lat, lng }, { lat: it.lat, lng: it.lon }),
          }))
          .sort((a, b) => a.km - b.km);
        setMosque(ranked[0] ?? null);
      } catch { /* silent */ }
    })();
    return () => ctrl.abort();
  }, [lat, lng]);

  // Derived
  const dist = userPos ? haversineKm(userPos, { lat, lng }) : null;
  const driveMin = dist != null ? Math.max(1, Math.round((dist / 35) * 60)) : null;
  const hour = useMemo(() => {
    if (startAt) return new Date(startAt).getHours();
    return new Date().getHours();
  }, [startAt]);
  const vibe = useMemo(
    () => vibeLine(sport, hour, weather?.temp ?? null, joinedCount, capacity),
    [sport, hour, weather?.temp, joinedCount, capacity],
  );
  const qibla = useMemo(() => Math.round(qiblaBearing({ lat, lng })), [lat, lng]);
  const wx = weather ? weatherLabel(weather.code) : null;

  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const geoUrl = `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(venueName ?? title)})`;

  return (
    <div className="relative">
      {/* Inline styles for marker animations + map skin */}
      <style>{`
        .psm-divicon { background: transparent; border: 0; }
        .psm-marker { position: relative; width: 56px; height: 56px; }
        .psm-pulse {
          position: absolute; inset: 0; margin: auto; width: 56px; height: 56px;
          border-radius: 9999px; border: 2px solid rgba(52,211,153,0.55);
          box-shadow: 0 0 24px 4px rgba(52,211,153,0.35);
          animation: psm-pulse 2.4s ease-out infinite;
        }
        .psm-pulse-2 { animation-delay: 1.2s; border-color: rgba(245,200,99,0.55); box-shadow: 0 0 22px 4px rgba(245,200,99,0.30); }
        .psm-core {
          position: absolute; inset: 0; margin: auto; width: 18px; height: 18px;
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
      `}</style>

      {/* Map shell */}
      <div
        className="psm-shell relative overflow-hidden rounded-3xl border border-white/5 bg-black"
        style={{ height }}
      >
        <div ref={ref} style={{ height: "100%", width: "100%" }} role="region" aria-label={`Live map for ${title}`} />

        {/* Ambient glow */}
        <div className="psm-ambient" aria-hidden />

        {/* Top-right chips */}
        <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-2">
          {wx && (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] font-medium text-pearl backdrop-blur-xl">
              <CloudSun className="h-3.5 w-3.5 text-emerald-glow" />
              <span>{weather!.temp}°</span>
              <span className="opacity-70">· {wx.label}</span>
            </div>
          )}
          {weather && (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] text-mist backdrop-blur-xl">
              <Wind className="h-3 w-3 text-emerald-glow/80" />
              <span>{weather.wind} km/h</span>
            </div>
          )}
          {dist != null && (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-semibold text-gold backdrop-blur-xl">
              <Navigation className="h-3 w-3" />
              <span>{dist.toFixed(1)} km</span>
              {driveMin && <span className="opacity-80">· {driveMin} min</span>}
            </div>
          )}
        </div>

        {/* Floating glass venue card */}
        <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/10 bg-black/55 p-3 backdrop-blur-2xl">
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
              <p className="mt-2 inline-flex items-start gap-1.5 rounded-full bg-gold/10 px-2.5 py-1 text-[10px] font-medium text-gold">
                <Sparkles className="mt-px h-3 w-3 shrink-0" />
                <span className="truncate">{vibe}</span>
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-1.5">
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-3 py-1.5 text-[11px] font-bold text-black shadow-lg shadow-emerald-core/30 active:scale-95"
              >
                <Navigation className="h-3 w-3" />
                Navigate
              </a>
              <a
                href={geoUrl}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-pearl"
              >
                <ExternalLink className="h-3 w-3" />
                Open in Maps
              </a>
            </div>
          </div>
          {isHost && dist != null && (
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-core/20 bg-emerald-core/5 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
              <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-glow" />
              Host view · {joinedCount}/{capacity} joined
            </div>
          )}
        </div>
      </div>

      {/* Deen strip */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {prayer && (
          <div className="rounded-2xl border border-emerald-core/20 bg-gradient-to-br from-emerald-core/10 to-transparent p-3">
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
              <MoonStar className="h-3 w-3" />
              Next prayer
            </div>
            <div className="mt-1 font-display text-base font-bold text-pearl">
              {prayer.name} · {prayer.at}
            </div>
            {prayer.mins != null && (
              <div className="text-[11px] text-mist">in {prayer.mins} min</div>
            )}
          </div>
        )}
        {mosque && (
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${mosque.lat},${mosque.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-2xl border border-gold/20 bg-gradient-to-br from-gold/10 to-transparent p-3 active:scale-[0.99]"
          >
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-gold">
              <MoonStar className="h-3 w-3" />
              Nearest masjid
            </div>
            <div className="mt-1 truncate font-display text-sm font-bold text-pearl">
              {mosque.name}
            </div>
            <div className="text-[11px] text-mist">{mosque.km.toFixed(1)} km away</div>
          </a>
        )}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
            <Compass className="h-3 w-3" />
            Qibla
          </div>
          <div className="mt-1 flex items-center gap-2">
            <div
              className="grid h-8 w-8 place-items-center rounded-full border border-gold/30 bg-black/40"
              style={{ transform: `rotate(${qibla}deg)` }}
              aria-label={`Qibla bearing ${qibla} degrees`}
            >
              <span className="text-gold">▲</span>
            </div>
            <div className="text-[11px] text-pearl">{qibla}° from north</div>
          </div>
        </div>
      </div>
    </div>
  );
}
