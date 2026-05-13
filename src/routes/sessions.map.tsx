import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, MapPin, Search, Users2, X as XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { listNearbySessions } from "@/lib/sessions.functions";
import { useGeoStore } from "@/lib/geo";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";
import { withAuthFallbackArray } from "@/lib/query-client";
import { transitions, dur, ease } from "@/lib/motion";
import {
  attachResizeListeners,
  createInvalidator,
  installModalLock,
} from "@/lib/leaflet-resize";

/**
 * Fullscreen premium session discovery map. Opens from the Sessions page
 * map button. Uses a dark CartoDB tile theme, emerald + gold pins, a
 * floating top overlay (back, search, quick chips), pin tap → floating
 * mini session card, and a draggable bottom sheet of nearby results
 * synced with the map.
 */
export const Route = createFileRoute("/sessions/map")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Map — ILWIR Sessions" }] }),
  component: SessionsMapPage,
});

type Marker = {
  id: string;
  lat: number;
  lng: number;
  title: string;
  featured?: boolean;
};

function SessionsMapPage() {
  const navigate = useNavigate();
  const geo = useGeoStore();
  const [query, setQuery] = useState("");
  const [sportId, setSportId] = useState<string | null>(null);
  const [when, setWhen] = useState<"any" | "today">("any");
  const [selected, setSelected] = useState<any | null>(null);
  const [sheetSnap, setSheetSnap] = useState<"peek" | "mid" | "full">("mid");

  useEffect(() => {
    if (geo.status === "idle") geo.request();
  }, [geo]);

  const { data: sports } = useQuery({
    queryKey: ["sports"],
    queryFn: withAuthFallbackArray<{ id: string; name: string; slug: string }>(async () => {
      const { data, error } = await supabase
        .from("sports")
        .select("id,name,slug")
        .in("name", ALLOWED_SPORTS as unknown as string[])
        .order("name");
      if (error) throw error;
      return data ?? [];
    }),
  });

  const fetchNearby = useServerFn(listNearbySessions);
  const { data, isLoading } = useInfiniteQuery({
    queryKey: ["nearby-sessions-map", { sportId, when, query, lat: geo.lat, lng: geo.lng }],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) =>
      (await fetchNearby({
        data: {
          lat: geo.lat,
          lng: geo.lng,
          radius_km: 25,
          sport_id: sportId,
          fee: "any",
          when,
          query: query || null,
          limit: 60,
          cursor: pageParam,
        },
      })) as any,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  });

  const sessions = useMemo<any[]>(
    () => (data?.pages ?? []).flatMap((p: any) => p?.items ?? []),
    [data],
  );

  const markers = useMemo<Marker[]>(
    () =>
      sessions
        .filter((s: any) => s.lat != null && s.lng != null)
        .map((s: any) => ({
          id: s.id,
          lat: s.lat,
          lng: s.lng,
          title: s.title,
          featured: !!s.featured,
        })),
    [sessions],
  );

  const center = useMemo(
    () => ({ lat: geo.lat ?? 1.3521, lng: geo.lng ?? 103.8198 }),
    [geo.lat, geo.lng],
  );

  return (
    <motion.div
      className="fixed inset-0 z-[60] bg-onyx"
      initial={{ opacity: 0, scale: 1.04, filter: "blur(8px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 1.02, filter: "blur(6px)" }}
      transition={{ duration: dur.cinematic, ease: ease.spring }}
    >
      <DarkLeafletMap
        center={center}
        markers={markers}
        onSelect={(id) => {
          const s = sessions.find((x: any) => x.id === id);
          if (s) {
            setSelected(s);
            setSheetSnap("peek");
          }
        }}
      />

      {/* Top floating overlay: back, search, quick chips */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate({ to: "/sessions" })}
            aria-label="Back to sessions"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--surface-glass)] text-pearl backdrop-blur-xl hairline-soft transition active:scale-[0.94]"
          >
            <ArrowLeft className="h-[18px] w-[18px]" />
          </button>
          <div className="group relative flex flex-1 items-center gap-2.5 rounded-full bg-[var(--surface-glass)] px-4 py-3 backdrop-blur-xl hairline-soft focus-within:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--emerald-glow)_55%,transparent),0_0_28px_-6px_color-mix(in_oklab,var(--emerald-glow)_45%,transparent)]">
            <Search className="h-4 w-4 text-mist group-focus-within:text-emerald-glow" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search nearby…"
              className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
            />
          </div>
        </div>

        <div className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Chip
            active={when === "today"}
            onClick={() => setWhen(when === "today" ? "any" : "today")}
            label="Active today"
          />
          {sports?.slice(0, 5).map((s: any) => (
            <Chip
              key={s.id}
              active={sportId === s.id}
              onClick={() => setSportId(sportId === s.id ? null : s.id)}
              label={s.name}
            />
          ))}
        </div>
      </div>

      {/* Floating mini card on pin tap */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={transitions.springSoft}
            className="absolute left-1/2 top-1/2 z-20 w-[280px] -translate-x-1/2 -translate-y-[140%] rounded-2xl bg-[var(--surface-glass)] p-4 backdrop-blur-2xl hairline-soft shadow-[0_24px_60px_-20px_rgba(0,0,0,0.7)]"
          >
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full text-mist hover:text-pearl"
              aria-label="Close"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
            <p className="pr-6 font-display text-base font-semibold text-pearl">
              {selected.title}
            </p>
            <p className="mt-0.5 text-[11px] uppercase tracking-[0.16em] text-emerald-glow">
              {selected.sports?.name ?? selected.sport_name ?? "Session"}
            </p>
            <div className="mt-3 flex items-center gap-3 text-[11px] text-mist">
              <span className="inline-flex items-center gap-1">
                <Users2 className="h-3 w-3" />
                {selected.joined_count ?? 0}/{selected.capacity ?? "—"}
              </span>
              {selected.distance_km != null && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {selected.distance_km.toFixed(1)} km
                </span>
              )}
              <span>{formatTime(selected.start_at)}</span>
            </div>
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: selected.id }}
              className="mt-3 inline-flex w-full items-center justify-center rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx glow-emerald-sm"
            >
              Quick join
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom sheet */}
      <BottomSheet
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        sessions={sessions}
        isLoading={isLoading}
        onPick={(s) => {
          setSelected(s);
          setSheetSnap("peek");
        }}
      />
    </motion.div>
  );
}

function Chip({
  active,
  onClick,
  label,
}: {
  active?: boolean;
  onClick?: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={!!active}
      className={cn(
        "shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] backdrop-blur-xl transition active:scale-[0.96]",
        active
          ? "bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] text-onyx glow-emerald-sm"
          : "bg-[var(--surface-glass)] text-mist hairline-soft hover:text-pearl",
      )}
    >
      {label}
    </button>
  );
}

function formatTime(iso?: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString(undefined, {
      hour: "numeric",
      minute: "2-digit",
      weekday: "short",
    });
  } catch {
    return "";
  }
}

/** Dark luxury Leaflet map. Lazy-imports leaflet on the client only. */
function DarkLeafletMap({
  center,
  markers,
  onSelect,
}: {
  center: { lat: number; lng: number };
  markers: Marker[];
  onSelect: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      if (!ref.current) return;
      const L = (await import("leaflet")).default;
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !ref.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current, { zoomControl: false }).setView(
          [center.lat, center.lng],
          13,
        );
        L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
          {
            attribution: "© OpenStreetMap, © CARTO",
            maxZoom: 19,
            subdomains: "abcd",
          },
        ).addTo(mapRef.current);
      }
      if (layerRef.current) layerRef.current.clearLayers();
      layerRef.current = L.layerGroup().addTo(mapRef.current);
      markers.forEach((m) => {
        const fill = m.featured ? "oklch(0.82 0.15 86)" : "oklch(0.78 0.16 156)";
        const ring = m.featured ? "oklch(0.95 0.06 86)" : "oklch(0.95 0.04 156)";
        const mk = L.circleMarker([m.lat, m.lng], {
          radius: m.featured ? 11 : 9,
          color: ring,
          weight: 2.5,
          fillColor: fill,
          fillOpacity: 0.92,
        });
        mk.on("click", () => onSelect(m.id));
        mk.bindTooltip(m.title, { direction: "top", offset: [0, -8] });
        mk.addTo(layerRef.current);
      });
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
  }, [center.lat, center.lng, JSON.stringify(markers)]);

  return (
    <div
      ref={ref}
      role="region"
      aria-label="Session discovery map"
      className="absolute inset-0 h-full w-full"
    />
  );
}

/** Draggable bottom sheet with three snap points. */
function BottomSheet({
  snap,
  onSnapChange,
  sessions,
  isLoading,
  onPick,
}: {
  snap: "peek" | "mid" | "full";
  onSnapChange: (s: "peek" | "mid" | "full") => void;
  sessions: any[];
  isLoading: boolean;
  onPick: (s: any) => void;
}) {
  const [vh, setVh] = useState(0);
  useEffect(() => {
    const update = () => setVh(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const heights = useMemo(
    () => ({ peek: 96, mid: Math.round(vh * 0.5), full: Math.round(vh * 0.88) }),
    [vh],
  );
  const h = heights[snap];

  return (
    <motion.div
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.18}
      onDragEnd={(_e, info) => {
        const dy = info.offset.y;
        if (dy < -50) onSnapChange(snap === "peek" ? "mid" : "full");
        else if (dy > 50) onSnapChange(snap === "full" ? "mid" : "peek");
      }}
      animate={{ height: h || 240 }}
      transition={transitions.springSoft}
      className="absolute inset-x-0 bottom-0 z-[15] overflow-hidden rounded-t-3xl bg-[var(--surface-glass)] backdrop-blur-2xl hairline-soft shadow-[0_-24px_60px_-20px_rgba(0,0,0,0.6)]"
    >
      <button
        type="button"
        onClick={() => onSnapChange(snap === "peek" ? "mid" : snap === "mid" ? "full" : "peek")}
        className="flex w-full flex-col items-center justify-center pt-3"
        aria-label="Toggle nearby list"
      >
        <span className="h-1 w-10 rounded-full bg-mist/40" aria-hidden />
        <span className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
          Nearby Sessions {sessions.length ? `· ${sessions.length}` : ""}
        </span>
      </button>
      <div className="mt-3 h-[calc(100%-56px)] overflow-y-auto px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        {isLoading && sessions.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-card/60" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="grid place-items-center px-4 py-12 text-center">
            <p className="font-display text-base font-semibold text-pearl">
              No nearby sessions tonight.
            </p>
            <p className="mt-1 text-[12px] text-mist">
              Start one and bring athletes together.
            </p>
            <Link
              to="/sessions/new"
              className="mt-4 inline-flex rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] px-5 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx glow-emerald-sm"
            >
              Host a session
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {sessions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onPick(s)}
                  className="w-full rounded-2xl bg-card/60 p-3 text-left transition hover:bg-card active:scale-[0.99]"
                >
                  <p className="line-clamp-1 font-display text-sm font-semibold text-pearl">
                    {s.title}
                  </p>
                  <div className="mt-1 flex items-center gap-3 text-[11px] text-mist">
                    <span className="text-emerald-glow">
                      {s.sports?.name ?? "Session"}
                    </span>
                    <span>{formatTime(s.start_at)}</span>
                    {s.distance_km != null && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {s.distance_km.toFixed(1)} km
                      </span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </motion.div>
  );
}
