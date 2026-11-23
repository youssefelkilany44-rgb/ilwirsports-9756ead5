import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAdminUsersGeo } from "@/lib/admin-users-geo.functions";
import {
  getLiveGlobeEvents,
  type LiveGlobeFeedEvent,
} from "@/lib/admin-live-globe.functions";
import { toneForType, useLiveGlobeEvents, type LiveGlobeEvent } from "./useLiveGlobeEvents";
import { Activity, Globe2, Radio, RefreshCw, Users2 } from "lucide-react";

// react-globe.gl is browser-only (THREE/WebGL). Lazy + Suspense + mounted gate.
const Globe = lazy(() => import("react-globe.gl").then((m) => ({ default: m.default })));

// Bundled local textures — no unpkg network dependency (latency/failure-proof).
const EARTH_NIGHT = "/textures/earth-night.jpg";
const EARTH_TOPOLOGY = "/textures/earth-topology.png";

const CANVAS_BG = "#02080a"; // dark obsidian canvas
const ATMOSPHERE_COLOR = "#10b981"; // emerald glow layer
const AUTO_ROTATE_SPEED = 0.2; // 360° slow spin (~5min/rev at default damping)
const FEED_POLL_MS = 20_000;

type CityPoint = {
  city: string;
  country: string;
  lat: number;
  lng: number;
  count: number;
  active7d: number;
  new30d: number;
  topSport: string;
  precision: "city" | "country";
};

/** Smoothly animating integer for the HUD tickers. */
function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const ref = useRef(value);
  useEffect(() => {
    const from = ref.current;
    const to = value;
    if (from === to) return;
    const start = performance.now();
    const dur = 600;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
      else ref.current = to;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{display.toLocaleString()}</>;
}

export function detectWebGL2(): boolean {
  if (typeof document === "undefined") return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

class GlobeErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function LiveViewGlobe({
  onOpenCity,
  minCount = 3,
  includeInternalTest = false,
  showcase = false,
}: {
  onOpenCity?: (city: string) => void;
  minCount?: number;
  includeInternalTest?: boolean;
  showcase?: boolean;
}) {
  const geoFn = useServerFn(getAdminUsersGeo);
  const feedFn = useServerFn(getLiveGlobeEvents);

  const geoQ = useQuery({
    queryKey: ["admin-users-geo", includeInternalTest, minCount],
    queryFn: () => geoFn({
      data: { includeInternalTest, privacyLevel: minCount >= 5 ? "showcase" : "operations" },
    }),
    staleTime: 60_000,
  });

  // Polling feed — realtime channels push instant events on top of this so a
  // dropped websocket never leaves the globe stale.
  const feedQ = useQuery({
    queryKey: ["admin-live-globe-feed"],
    queryFn: () => feedFn({ data: { limit: 40 } }),
    enabled: !showcase,
    refetchInterval: FEED_POLL_MS,
    staleTime: 15_000,
  });

  const [mounted, setMounted] = useState(false);
  const [globeCapability, setGlobeCapability] = useState<boolean | null>(null);
  const [globeAttempt, setGlobeAttempt] = useState(0);
  useEffect(() => {
    setMounted(true);
    setGlobeCapability(detectWebGL2());
  }, []);

  const globeRef = useRef<any>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 520 });
  useEffect(() => {
    if (!wrapRef.current) return;
    const el = wrapRef.current;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: Math.max(420, Math.min(680, el.clientWidth * 0.62)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-rotate 360 via OrbitControls; pause while the user interacts.
  useEffect(() => {
    if (!mounted || !globeRef.current?.controls) return;
    const controls = globeRef.current.controls();
    if (!controls) return;
    controls.autoRotate = true;
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
    controls.enableDamping = true;
    const stop = () => {
      controls.autoRotate = false;
    };
    const resume = () => {
      controls.autoRotate = true;
    };
    el_interaction(wrapRef.current!, stop, resume);
    return () => el_cleanup(wrapRef.current);
  }, [mounted, size.w, size.h]);

  const cities: CityPoint[] = useMemo(() => {
    const actualCities = ((geoQ.data?.cities ?? []) as any[])
      .filter((c) => c.count >= minCount && Number.isFinite(c.lat) && Number.isFinite(c.lng))
      .map((c) => ({ ...c, precision: "city" as const }));
    // Country fallback represents users' explicitly declared country ONLY,
    // never an inferred city or a real-time position.
    const countries = ((geoQ.data?.countryFallbacks ?? []) as any[])
      .filter((c) => c.count >= minCount && Number.isFinite(c.lat) && Number.isFinite(c.lng))
      .map((c) => ({
        ...c, city: c.country, precision: "country" as const,
        topSport: "Country-level only",
      }));
    return [...actualCities, ...countries];
  }, [geoQ.data, minCount]);

  // user_id → city hint map so realtime ripples land on real mapped cities.
  // The aggregate endpoint doesn't expose per-user rows (privacy by design),
  // so we derive hints from city presence only when the feed provides them.
  const cityByUser = useMemo(() => new Map<string, string>(), []);

  // Showcase is aggregate-only: no realtime subscriptions or individual event feed.
  const realtime = useLiveGlobeEvents(cityByUser, !showcase);

  // ---- Shockwave rings -------------------------------------------------------
  type Ring = {
    id: string;
    lat: number;
    lng: number;
    color: string;
    maxR: number;
    speed: number;
  };
  const [rings, setRings] = useState<Ring[]>([]);

  const spawnRing = useCallback(
    (cityName: string, color: string, maxR = 4.5, speed = 2.2) => {
      const pt = cities.find(
        (c) => c.city.toLowerCase() === cityName.toLowerCase(),
      );
      // Never fabricate coordinates — only mapped cities get ripples.
      if (!pt) return;
      const ring: Ring = { id: `r:${Date.now()}:${Math.random()}`, lat: pt.lat, lng: pt.lng, color, maxR, speed };
      setRings((prev) => [...prev.slice(-14), ring]);
      window.setTimeout(() => {
        setRings((prev) => prev.filter((r) => r.id !== ring.id));
      }, 4200);
    },
    [cities],
  );

  // Realtime events → instant shockwaves.
  useEffect(() => {
    if (showcase) return;
    const off = realtime.onEvent((ev: LiveGlobeEvent) => {
      if (!ev.city) return;
      spawnRing(ev.city, toneForType(ev.type), ev.type === "signup" ? 4.5 : 3.6, 2.2);
    });
    return () => {
      off();
    };
  }, [realtime, spawnRing, showcase]);

  // Polling feed → shockwaves for anything newer than the last seen row.
  const lastFeedTsRef = useRef<string | null>(null);
  useEffect(() => {
    if (showcase) return;
    const items: LiveGlobeFeedEvent[] = feedQ.data?.events ?? [];
    if (!items.length) return;
    const newest = items[0]?.ts ?? null;
    const prev = lastFeedTsRef.current;
    lastFeedTsRef.current = newest;
    if (!prev) return; // first load: baseline, don't flood
    for (const it of items.slice(0, 8)) {
      if (!it.ts || it.ts <= prev) continue;
      if (it.city) spawnRing(it.city, toneForType(it.type), 3.6, 1.8);
    }
  }, [feedQ.data, spawnRing, showcase]);

  // No synthetic paths: city associations do not prove travel between hubs.
  const arcsData: never[] = [];

  const maxCount = Math.max(1, ...cities.map((c) => c.count));

  const pointLabel = useCallback(
    (d: any) => {
      const growth7d =
        d.new30d > 0 ? `+${d.new30d} new / 30d` : "no new sign-ups in 30d";
      return `
        <div style="background:#02080af2;border:1px solid #064e3b;padding:10px 12px;border-radius:10px;color:#d1fae5;font-family:system-ui;font-size:12px;min-width:180px">
          <div style="font-weight:700;color:#6ee7b7;font-size:13px">${d.precision === "country" ? d.country : d.city + ", " + d.country}</div>
          <div style="margin-top:4px">${d.count} players · ${d.active7d} active 7d</div>
          <div style="opacity:.75">${d.precision === "country" ? "Declared country only; city unreported" : "Top sport: " + d.topSport}</div>
          <div style="opacity:.75">${growth7d}</div>
          <div style="margin-top:4px;opacity:.55;font-size:10px">${d.precision === "country" ? "Country aggregate; not a precise location" : "Click to drill down"}</div>
        </div>`;
    },
    [],
  );

  // ---- HUD metrics ------------------------------------------------------------
  const totals = geoQ.data?.totals;
  const summary = feedQ.data?.summary;
  const eventsPerMin = showcase ? 0 : feedQ.data?.eventsPerMinute ?? 0;
  const retryGlobe = () => {
    setGlobeAttempt((attempt) => attempt + 1);
    setGlobeCapability(detectWebGL2());
  };
  const globeFallback = (
    <div className="flex h-[460px] flex-col items-center justify-center p-6 text-center">
      <Globe2 className="mb-3 h-8 w-8 text-amber-300" />
      <p className="text-sm font-semibold text-amber-100">3D globe unavailable</p>
      <p className="mt-1 text-xs text-amber-100/70">
        City aggregates remain available without WebGL2.
      </p>
      <div className="mt-4 max-w-lg overflow-x-auto rounded-lg border border-emerald-900/40">
        <table className="min-w-max text-left text-xs">
          <thead className="text-emerald-200/60">
            <tr>
              <th className="px-3 py-2">City</th>
              <th className="px-3 py-2">Players</th>
              <th className="px-3 py-2">Active 7d</th>
            </tr>
          </thead>
          <tbody>
            {cities.map((city) => (
              <tr key={`${city.city}:${city.country}`} className="border-t border-emerald-900/30">
                <td className="px-3 py-2">
                  {city.precision === "country" ? city.country + " (declared)" : city.city + ", " + city.country}
                </td>
                <td className="px-3 py-2">{city.count}</td>
                <td className="px-3 py-2">{city.active7d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        onClick={retryGlobe}
        className="mt-4 min-h-11 rounded-lg border border-amber-400/30 px-3 text-xs"
      >
        Try 3D again
      </button>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className={showcase ? "grid min-w-0 grid-cols-1 gap-3" : "grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_280px]"}>
        <div
          ref={wrapRef}
          className="relative min-w-0 overflow-hidden rounded-xl border border-emerald-900/50"
          style={{ background: CANVAS_BG, minHeight: 460 }}
          data-testid="live-view-globe"
        >
          {/* Glassmorphism HUD */}
          <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex flex-wrap gap-2">
            <HudCell icon={<Radio className="h-3 w-3 text-emerald-300" />} label="Online now (5m)">
              <AnimatedNumber value={totals?.onlineNow ?? 0} />
            </HudCell>
            <HudCell icon={<Users2 className="h-3 w-3 text-emerald-300" />} label="Real athletes">
              <AnimatedNumber value={totals?.users ?? 0} />
            </HudCell>
            <HudCell icon={<Globe2 className="h-3 w-3 text-emerald-300" />} label="Countries">
              <AnimatedNumber value={totals?.countries ?? 0} />
            </HudCell>
            {!showcase && (
              <HudCell icon={<Activity className="h-3 w-3 text-emerald-300" />} label="Events/min">
                <AnimatedNumber value={eventsPerMin} />
              </HudCell>
            )}
            <HudCell icon={<span className="text-[9px]">HUB</span>} label="Top hub">
              {totals?.topCity ?? "—"}
            </HudCell>
          </div>

          {geoQ.isError && (
            <div role="alert" className="absolute left-3 right-3 top-32 z-10 rounded-xl border border-rose-500/40 bg-black/90 p-3 text-xs text-rose-100">
              Geographic data could not be loaded; no map pins or counts are being inferred.
            </div>
          )}
          {cities.length === 0 && !geoQ.isLoading && !geoQ.isError && (
            <div className="pointer-events-none absolute left-3 right-3 top-32 z-10 rounded-xl border border-amber-400/30 bg-[#02080ae0] p-3 text-center text-xs text-amber-100 shadow-lg">
              No city or declared-country group meets the privacy threshold yet.
              {geoQ.data?.totals?.unmapped ? " City fields are missing; no locations are invented." : ""}
            </div>
          )}

          {/* Never expose realtime feed status in aggregate-only showcase. */}
          {!showcase && <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-full border border-emerald-900/60 bg-[#02080acc] px-2.5 py-1 text-[10px] backdrop-blur-md">
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                realtime.channelsLive > 0 ? "animate-pulse bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {realtime.channelsLive > 0
              ? `Realtime live · ${realtime.channelsLive} channel${realtime.channelsLive === 1 ? "" : "s"}`
              : "Polling mode · 20s"}
          </div>}

          {geoQ.isLoading || !mounted ? (
            <div className="flex h-[460px] items-center justify-center text-sm text-emerald-200/60">
              Loading live view…
            </div>
          ) : globeCapability === null ? (
            <div className="flex h-[460px] items-center justify-center text-sm text-emerald-200/60">
              Loading live view…
            </div>
          ) : globeCapability === false ? (
            globeFallback
          ) : (
            <GlobeErrorBoundary key={globeAttempt} fallback={globeFallback}>
              <Suspense fallback={<div className="h-[460px]" />}>
                <Globe
                ref={globeRef as any}
                width={size.w}
                height={size.h}
                backgroundColor={CANVAS_BG}
                globeImageUrl={EARTH_NIGHT}
                bumpImageUrl={EARTH_TOPOLOGY}
                atmosphereColor={ATMOSPHERE_COLOR}
                atmosphereAltitude={0.22}
                pointsData={cities}
                pointLat={(d: any) => d.lat}
                pointLng={(d: any) => d.lng}
                pointAltitude={(d: any) => 0.02 + (d.count / maxCount) * 0.42}
                pointRadius={(d: any) => 0.24 + (d.active7d / maxCount) * 0.9}
                pointColor={(d: any) => (d.precision === "country" ? "#fbbf24" : d.active7d > 0 ? "#10b981" : "#0f766e")}
                pointResolution={8}
                pointLabel={pointLabel}
                onPointClick={(d: any) => {
                  if (globeRef.current?.pointOfView) {
                    globeRef.current.pointOfView({ lat: d.lat, lng: d.lng, altitude: 1.4 }, 850);
                  }
                  if (d.precision === "city") onOpenCity?.(d.city);
                }}
                ringsData={rings}
                ringLat={(d: any) => d.lat}
                ringLng={(d: any) => d.lng}
                ringColor={(d: any) => (t: number) =>
                  `${d.color}${Math.round((1 - t) * 200)
                    .toString(16)
                    .padStart(2, "0")}`}
                ringMaxRadius={(d: any) => d.maxR}
                ringPropagationSpeed={(d: any) => d.speed}
                ringRepeatPeriod={900}
                arcsData={arcsData}
                arcStartLat={(d: any) => d.startLat}
                arcStartLng={(d: any) => d.startLng}
                arcEndLat={(d: any) => d.endLat}
                arcEndLng={(d: any) => d.endLng}
                arcColor={(d: any) => d.color}
                arcAltitudeAutoScale={0.45}
                arcStroke={0.35}
                arcsTransitionDuration={1200}
                />
              </Suspense>
            </GlobeErrorBoundary>
          )}

        </div>

        {!showcase && (
          <LiveEventTicker
            events={(feedQ.data?.events ?? []).map((e) => ({
              ...e,
              source: "poll" as const,
            }))}
            loading={feedQ.isLoading}
            error={!!feedQ.error}
          />
        )}
      </div>
    </div>
  );
}

// Pointer interaction helpers to pause auto-rotate while dragging/zooming.
const interactionMap = new WeakMap<HTMLElement, { stop: EventListener; resume: EventListener }>();
function el_interaction(el: HTMLElement, stop: () => void, resume: () => void) {
  const s: EventListener = stop;
  const r: EventListener = resume;
  el.addEventListener("pointerdown", s);
  el.addEventListener("wheel", s, { passive: true });
  el.addEventListener("pointerleave", r);
  el.addEventListener("pointerup", r);
  interactionMap.set(el, { stop: s, resume: r });
}
function el_cleanup(el: HTMLElement | null) {
  if (!el) return;
  const pair = interactionMap.get(el);
  if (!pair) return;
  el.removeEventListener("pointerdown", pair.stop);
  el.removeEventListener("wheel", pair.stop);
  el.removeEventListener("pointerleave", pair.resume);
  el.removeEventListener("pointerup", pair.resume);
}

function HudCell({
  icon,
  label,
  children,
}: {
  icon?: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-emerald-900/60 bg-[#04100ccc] px-2.5 py-1.5 backdrop-blur-md">
      <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-emerald-200/60">
        {icon} {label}
      </div>
      <div className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-100">{children}</div>
    </div>
  );
}

function LiveEventTicker({
  events,
  loading,
  error,
}: {
  events: (LiveGlobeFeedEvent & { source: "poll" })[];
  loading: boolean;
  error: boolean;
}) {
  void realtime_noop;
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20">
      <div className="border-b border-emerald-900/40 px-3 py-2 text-xs uppercase tracking-wider text-emerald-200/60">
        Live event ticker
      </div>
      {error && (
        <div className="px-3 py-4 text-xs text-red-200/70">Feed unavailable — retrying.</div>
      )}
      {!loading && !error && events.length === 0 && (
        <div className="px-3 py-6 text-xs text-emerald-200/50">
          No eligible events yet — honest empty state, no synthetic activity.
        </div>
      )}
      <ul className="max-h-[380px] divide-y divide-emerald-900/30 overflow-y-auto">
        {events.map((e) => (
          <li key={e.id} className="flex items-start gap-2 px-3 py-2 text-xs">
            <span
              className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full"
              style={{ background: toneForType(e.type) }}
              aria-hidden
            />
            <div className="min-w-0">
              <div className="font-medium text-emerald-100">{e.action}</div>
              <div className="text-emerald-200/50">
                {[e.city, new Date(e.ts).toLocaleTimeString()].filter(Boolean).join(" · ")}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const realtime_noop = undefined;
