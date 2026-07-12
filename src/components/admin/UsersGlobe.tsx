import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAdminUsersGeo } from "@/lib/admin-users-geo.functions";
import { Button } from "@/components/ui/button";
import { Play, Pause, X } from "lucide-react";

// react-globe.gl is browser-only (THREE/WebGL). Lazy + Suspense + mounted gate.
const Globe = lazy(() => import("react-globe.gl").then((m) => ({ default: m.default })));

type Filter = "all" | "active" | "new" | "sport";

export function UsersGlobe() {
  const geoFn = useServerFn(getAdminUsersGeo);
  const q = useQuery({
    queryKey: ["admin-users-geo"],
    queryFn: () => geoFn(),
    staleTime: 60_000,
  });

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [filter, setFilter] = useState<Filter>("all");
  const [sport, setSport] = useState<string>("");
  const [selected, setSelected] = useState<any | null>(null);
  const [playing, setPlaying] = useState(false);
  const [monthIdx, setMonthIdx] = useState<number>(-1); // -1 = all months
  const globeRef = useRef<any>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 520 });

  useEffect(() => {
    if (!wrapRef.current) return;
    const el = wrapRef.current;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: Math.max(420, Math.min(640, el.clientWidth * 0.62)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const months = q.data?.growth?.map((g) => g.month) ?? [];

  useEffect(() => {
    if (!playing || months.length === 0) return;
    const id = window.setInterval(() => {
      setMonthIdx((i) => {
        if (i + 1 >= months.length) {
          setPlaying(false);
          return months.length - 1;
        }
        return i + 1;
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [playing, months.length]);

  const cities = q.data?.cities ?? [];

  const filtered = useMemo(() => {
    let arr = cities.map((c) => ({ ...c, value: c.count }));
    if (filter === "active")
      arr = arr.map((c) => ({ ...c, value: c.active7d })).filter((c) => c.value > 0);
    else if (filter === "new")
      arr = arr.map((c) => ({ ...c, value: c.new30d })).filter((c) => c.value > 0);
    else if (filter === "sport" && sport) arr = arr.filter((c) => c.topSport === sport);
    return arr;
  }, [cities, filter, sport]);

  const sportOptions = useMemo(() => {
    const s = new Set<string>();
    cities.forEach((c) => c.topSport && s.add(c.topSport));
    return Array.from(s).sort();
  }, [cities]);

  const max = Math.max(1, ...filtered.map((c) => c.value));

  const handleCityClick = (d: any) => {
    setSelected(d);
    if (globeRef.current?.pointOfView) {
      globeRef.current.pointOfView({ lat: d.lat, lng: d.lng, altitude: 1.5 }, 900);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "active", "new", "sport"] as Filter[]).map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filter === f ? "default" : "outline"}
            onClick={() => setFilter(f)}
            className={
              filter === f
                ? "bg-emerald-600 text-emerald-50 hover:bg-emerald-500"
                : "border-emerald-900/50 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-900/40"
            }
          >
            {f === "all" && "All Users"}
            {f === "active" && "Active (7d)"}
            {f === "new" && "New (30d)"}
            {f === "sport" && "By Sport"}
          </Button>
        ))}
        {filter === "sport" && (
          <select
            value={sport}
            onChange={(e) => setSport(e.target.value)}
            className="h-9 rounded-md border border-emerald-900/50 bg-emerald-950/40 px-2 text-xs text-emerald-100"
          >
            <option value="">Pick a sport…</option>
            {sportOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (months.length === 0) return;
              setPlaying((p) => !p);
              if (monthIdx < 0) setMonthIdx(0);
            }}
            className="border-emerald-900/50 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-900/40"
          >
            {playing ? <Pause className="mr-1 h-3 w-3" /> : <Play className="mr-1 h-3 w-3" />}
            {playing ? "Pause" : "Play growth"}
          </Button>
          {monthIdx >= 0 && months[monthIdx] && (
            <span className="text-xs text-emerald-200/70">{months[monthIdx]}</span>
          )}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
        <div
          ref={wrapRef}
          className="relative overflow-hidden rounded-xl border border-emerald-900/40 bg-[#02080a]"
          style={{ minHeight: 440 }}
        >
          <StatsOverlay totals={q.data?.totals} />

          {q.isLoading || !mounted ? (
            <div className="flex h-[440px] items-center justify-center text-sm text-emerald-200/60">
              Loading globe…
            </div>
          ) : (
            <Suspense fallback={<div className="h-[440px]" />}>
              <Globe
                ref={globeRef as any}
                width={size.w}
                height={size.h}
                backgroundColor="#02080a"
                globeImageUrl="//unpkg.com/three-globe/example/img/earth-night.jpg"
                bumpImageUrl="//unpkg.com/three-globe/example/img/earth-topology.png"
                atmosphereColor="#10b981"
                atmosphereAltitude={0.18}
                pointsData={filtered}
                pointLat={(d: any) => d.lat}
                pointLng={(d: any) => d.lng}
                pointAltitude={(d: any) => 0.02 + (d.value / max) * 0.45}
                pointRadius={(d: any) => 0.25 + (d.value / max) * 1.2}
                pointColor={() => "#10b981"}
                pointResolution={6}
                pointLabel={(d: any) => `
                  <div style="background:#02080a;border:1px solid #064e3b;padding:8px 10px;border-radius:8px;color:#d1fae5;font-family:system-ui;font-size:12px">
                    <div style="font-weight:600;color:#6ee7b7">${d.city}</div>
                    <div>${d.value} ${filter === "active" ? "active" : filter === "new" ? "new" : "users"}</div>
                    <div style="opacity:.7">Top: ${d.topSport}</div>
                  </div>`}
                onPointClick={handleCityClick}
                ringsData={selected ? [selected] : []}
                ringLat={(d: any) => d.lat}
                ringLng={(d: any) => d.lng}
                ringColor={() => "rgba(16,185,129,0.6)"}
                ringMaxRadius={4}
                ringPropagationSpeed={2}
                ringRepeatPeriod={1200}
              />
            </Suspense>
          )}
        </div>

        <CitySidebar selected={selected} onClose={() => setSelected(null)} filter={filter} />
      </div>
    </div>
  );
}

function StatsOverlay({ totals }: { totals?: any }) {
  if (!totals) return null;
  const items = [
    { label: "Total users", value: totals.users },
    { label: "Countries", value: totals.countries },
    { label: "Top city", value: totals.topCity },
    { label: "Online now", value: totals.onlineNow ?? 0 },
    { label: "Active (7d)", value: totals.active7d ?? totals.activeNow ?? 0 },
  ];
  return (
    <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap gap-2">
      {items.map((i) => (
        <div
          key={i.label}
          className="rounded-md border border-emerald-900/50 bg-emerald-950/70 px-2.5 py-1.5 text-xs backdrop-blur-md"
        >
          <div className="text-[10px] uppercase tracking-wide text-emerald-200/50">{i.label}</div>
          <div className="font-semibold text-emerald-100">{i.value}</div>
        </div>
      ))}
    </div>
  );
}

function CitySidebar({
  selected,
  onClose,
  filter,
}: {
  selected: any | null;
  onClose: () => void;
  filter: Filter;
}) {
  if (!selected) {
    return (
      <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-4 text-xs text-emerald-200/60">
        Click a city dot on the globe to see its breakdown.
      </div>
    );
  }
  const rows = [
    ["Total users", selected.count],
    ["Active (7d)", selected.active7d],
    ["New (30d)", selected.new30d],
    ["Top sport", selected.topSport],
    ["Country", selected.country],
  ];
  void filter;
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/30 p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="text-base font-semibold text-emerald-50">{selected.city}</div>
          <div className="text-xs text-emerald-200/60">{selected.country}</div>
        </div>
        <button
          onClick={onClose}
          className="rounded p-1 text-emerald-200/60 hover:bg-emerald-900/40 hover:text-emerald-100"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <dl className="space-y-1.5 text-xs">
        {rows.map(([k, v]) => (
          <div key={String(k)} className="flex justify-between gap-2">
            <dt className="text-emerald-200/60">{k}</dt>
            <dd className="font-medium text-emerald-100">{String(v)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
