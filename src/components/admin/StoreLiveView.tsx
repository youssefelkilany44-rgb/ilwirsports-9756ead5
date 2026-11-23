import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getStoreLiveView, type StoreLiveCountryPoint } from "@/lib/admin-store-live-view.functions";
import { Activity, Eye, Globe2, Map, RefreshCw, ShoppingCart, CreditCard, Radio, MonitorPlay } from "lucide-react";

const Globe = lazy(() => import("react-globe.gl").then((mod) => ({ default: mod.default })));
const EARTH_TEXTURE = "/textures/earth-night.jpg";
const TOPOLOGY = "/textures/earth-topology.png";

class GlobeBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function SummaryMetric({
  icon: Icon, label, value, explanation,
}: {
  icon: typeof Activity;
  label: string;
  value: number;
  explanation: string;
}) {
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-black/40 p-3">
      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-emerald-200/70">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-50">{value}</div>
      <p className="mt-1 text-[10px] leading-snug text-emerald-100/50">{explanation}</p>
    </div>
  );
}

/**
 * Equal-angle country reference map. Dots are pinned to known country anchors,
 * NOT actual visitor GPS positions. The local equirectangular Earth texture
 * renders even without WebGL; no external tile API or third-party tracking.
 */
function FlatCountryMap({ points, unavailable = false }: { points: StoreLiveCountryPoint[]; unavailable?: boolean }) {
  return (
    <div
      className="relative aspect-[2/1] w-full overflow-hidden rounded-xl border border-emerald-900/50 bg-[#021116] bg-[length:100%_100%] bg-center bg-no-repeat"
      style={{ backgroundImage: "url(" + EARTH_TEXTURE + ")" }}
      role="img"
      aria-label="World map with country-level declared-location markers"
      data-testid="store-live-map-2d"
    >
      {points.map((point) => {
        const left = ((point.lng + 180) / 360) * 100;
        const top = ((90 - point.lat) / 180) * 100;
        return (
          <div
            key={point.code}
            role="presentation"
            title={point.country + ": " + point.sessions30d + " store tab sessions in 30 days, country from account preference"}
            style={{ left: left + "%", top: top + "%" }}
            className="absolute -translate-x-1/2 -translate-y-1/2"
          >
            <span className="block h-3 w-3 rounded-full border border-yellow-100 bg-amber-400 shadow-[0_0_20px_5px_rgba(251,191,36,.55)] sm:h-4 sm:w-4" />
          </div>
        );
      })}
      {points.length === 0 && (
        <div className="absolute inset-x-3 bottom-3 rounded-lg border border-amber-500/30 bg-black/80 p-3 text-center text-xs text-amber-100">
          {unavailable
            ? "Live geographic data unavailable. The Earth reference remains visible without inferred pins."
            : "No country aggregate meets the 3-account privacy threshold. Earth view remains available; locations are not guessed."}
        </div>
      )}
      <div className="absolute left-3 top-3 rounded-md border border-emerald-900/60 bg-black/70 px-2 py-1 text-[10px] text-emerald-100">
        Country-level activity · last 30 days
      </div>
    </div>
  );
}

function StoreGlobe({ points }: { points: StoreLiveCountryPoint[] }) {
  const ref = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 720, height: 420 });
  useEffect(() => {
    if (!containerRef.current) return;
    const node = containerRef.current;
    const observer = new ResizeObserver(() => {
      setDimensions({ width: Math.max(250, node.clientWidth), height: node.clientWidth < 640 ? 340 : 480 });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const controls = ref.current?.controls?.();
    if (!controls) return;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.25;
    controls.enableDamping = true;
    return () => { controls.autoRotate = false; };
  }, [dimensions.width, dimensions.height]);
  return (
    <div ref={containerRef} className="relative w-full overflow-hidden rounded-xl border border-emerald-900/50 bg-[#02080a]" data-testid="store-live-map-3d">
      <Globe
        ref={ref}
        width={dimensions.width}
        height={dimensions.height}
        backgroundColor="#02080a"
        globeImageUrl={EARTH_TEXTURE}
        bumpImageUrl={TOPOLOGY}
        atmosphereColor="#10b981"
        atmosphereAltitude={0.18}
        pointsData={points}
        pointLat={(d: any) => d.lat}
        pointLng={(d: any) => d.lng}
        pointAltitude={(d: any) => 0.1 + Math.min(0.22, d.sessions30d / 400)}
        pointRadius={0.45}
        pointColor={() => "#fbbf24"}
        pointLabel={(d: any) => d.country + " (declared country only): " + d.sessions30d + " tab sessions in 30 days"}
        onPointClick={(d: any) => ref.current?.pointOfView?.({ lat: d.lat, lng: d.lng, altitude: 1.7 }, 900)}
      />
      {points.length === 0 && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg border border-amber-500/30 bg-black/80 p-3 text-center text-xs text-amber-100">
          No verified country aggregate yet. The globe is real; no visitor locations are invented.
        </div>
      )}
    </div>
  );
}

export function StoreLiveView() {
  const load = useServerFn(getStoreLiveView);
  const query = useQuery({
    queryKey: ["store-live-view-v1"],
    queryFn: () => load(),
    refetchInterval: 20_000,
    staleTime: 15_000,
    retry: 1,
  });
  const [mode, setMode] = useState<"2d" | "3d">("3d");
  const [webgl2, setWebgl2] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    try {
      setWebgl2(Boolean(document.createElement("canvas").getContext("webgl2")));
      if (window.innerWidth < 640 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) setMode("2d");
    } catch {
      setWebgl2(false);
      setMode("2d");
    }
  }, []);
  // Never present cached visitor data as current after a failed refresh,
  // including a newly revoked admin role; show an explicit unavailable state.
  const data = query.isError ? undefined : query.data;
  const countries = useMemo(() => data?.countryPoints ?? [], [data]);
  const error = query.error instanceof Error ? query.error.message : "Cannot retrieve live store signals.";
  const partial = Boolean(data?.activePartial || data?.historicalPartial);
  return (
    <section className="space-y-3 rounded-2xl border border-emerald-700/30 bg-gradient-to-b from-[#061c17] via-[#020c0b] to-[#020706] p-3 sm:p-5" aria-label="Store Live View" data-testid="store-live-view">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-emerald-50">
            <Globe2 className="h-5 w-5 text-emerald-300" /> Store Live View
          </h2>
          <p className="mt-1 text-[11px] text-emerald-100/65">
            20-second refresh · real store tab activity · country markers from declared preferences only
          </p>
          <p className="mt-0.5 text-[10px] text-emerald-200/55">
            {data ? "Snapshot: " + new Date(data.updatedAt).toLocaleTimeString() : "No snapshot yet"}
            {query.isFetching ? " · refreshing" : ""}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setMode("2d")} aria-pressed={mode === "2d"}
            className={"inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-xs " + (mode === "2d" ? "border-emerald-400 bg-emerald-500/20 text-emerald-100" : "border-emerald-900 text-emerald-100/60")}>
            <Map className="h-3.5 w-3.5" /> 2D
          </button>
          <button type="button" onClick={() => setMode("3d")} aria-pressed={mode === "3d"} disabled={!webgl2}
            className={"inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-xs disabled:opacity-40 " + (mode === "3d" ? "border-emerald-400 bg-emerald-500/20 text-emerald-100" : "border-emerald-900 text-emerald-100/60")}>
            <Globe2 className="h-3.5 w-3.5" /> 3D
          </button>
          <button type="button" onClick={() => void query.refetch()} disabled={query.isFetching}
            aria-label="Refresh live map" className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-emerald-900 px-3 text-xs text-emerald-100 disabled:opacity-40">
            <RefreshCw className={"h-3.5 w-3.5 " + (query.isFetching ? "animate-spin" : "")} /> Refresh
          </button>
        </div>
      </div>
      {query.isError && (
        <>
          <div role="alert" className="rounded-lg border border-rose-600/40 bg-rose-950/40 p-3 text-xs text-rose-100">
            Live telemetry unavailable: {error}. Showing no fabricated counts.
          </div>
          <FlatCountryMap points={[]} unavailable />
        </>
      )}
      {partial && (
        <p role="status" className="text-xs text-amber-200">
          Source read reached its bounded window. Counts are lower bounds, not complete totals.
        </p>
      )}
      {data && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <SummaryMetric icon={Eye} label="Active tabs · 5m" value={data?.activeTabSessions5m ?? 0}
          explanation="Distinct tab IDs seen recently, not unique people." />
        <SummaryMetric icon={ShoppingCart} label="Cart-add tabs · 10m" value={data?.activeCarts10m ?? 0}
          explanation="Tab IDs with recorded add-to-cart events." />
        <SummaryMetric icon={CreditCard} label="Checkout · 10m" value={data?.checkoutEvents10m ?? 0}
          explanation="Recorded server checkout-start events." />
        <SummaryMetric icon={Radio} label="Payments · 10m" value={data?.paymentEvents10m ?? 0}
          explanation="Server payment-success events; not revenue." />
      </div>}
      {!data && query.isLoading && <div className="flex h-40 items-center justify-center text-sm text-emerald-100/60">Loading the live store source…</div>}
      {data && (
        <>
          {!mounted || mode === "2d" || !webgl2 ? (
            <FlatCountryMap points={countries} />
          ) : (
            <GlobeBoundary fallback={<FlatCountryMap points={countries} />}>
              <Suspense fallback={<div className="flex h-80 items-center justify-center text-emerald-100/60">Loading 3D Earth…</div>}>
                <StoreGlobe points={countries} />
              </Suspense>
            </GlobeBoundary>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-200/60">
            <span><MonitorPlay className="mr-1 inline h-3.5 w-3.5" /> {data.locationKnownTabs30d} tab sessions linked to declared countries in 30 days</span>
            <span>{data.locationUnknownTabs30d} without country data · {countries.length} privacy-safe country markers</span>
          </div>
          <p className="text-[11px] leading-relaxed text-emerald-100/60">
            A gold marker represents at least three known accounts reporting the same country, not their current position.
            No pin means geographic data is unavailable, not that no one is browsing. Tracking uses existing anonymous tab session IDs without GPS.
          </p>
          {data.locationState === "unavailable" && <p className="text-xs text-amber-200">Declared country information could not be read. Live tab counts remain independent.</p>}
        </>
      )}
    </section>
  );
}
