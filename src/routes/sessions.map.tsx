import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { isUUID } from "@/lib/routes";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Box, CalendarDays, ChevronRight, Clock, Crown, Flame, Loader2, MapPin, MapPinOff, Radar, Search, ShieldCheck, SlidersHorizontal, Users2, X as XIcon } from "lucide-react";
import { deterministicReason, getSessionFacts } from "@/lib/recommendation-text";
import { z } from "zod";
import { MapChip as Chip } from "@/components/map/MapChip";
import { MapLibreDiscoveryMap } from "@/components/map/MapLibreDiscoveryMap";
import { cn } from "@/lib/utils";
import { listNearbySessions } from "@/lib/sessions.functions";
import { listMyHostedMapSessions } from "@/lib/sessions/host-map.functions";
import { hostedMapLocations } from "@/lib/sessions/host-map-derive";
import { resolveHostingMapAccess } from "@/lib/sessions/hosting-map-access";
import { deriveMapMarkers } from "@/lib/sessions-list-derive";
import { useGeoStore } from "@/lib/geo";
import { useDiscoveryOrigin, useDiscoveryMode } from "@/lib/discovery-origin";
import { useAuth } from "@/lib/auth";
import { isActorChangedError, readForSessionActor } from "@/lib/session-query-actor";
import { useSportsCatalog } from "@/hooks/use-sports-catalog";
import { transitions, dur, ease } from "@/lib/motion";
import { haptic } from "@/lib/haptics";
import { attachResizeListeners, createInvalidator, installModalLock } from "@/lib/leaflet-resize";
import { useSessionParticipation } from "@/hooks/use-session-participation";
import { supabase } from "@/integrations/supabase/client";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { createBaseLayer, type MapTileProvider } from "@/lib/map/tile-provider";
import { createSessionClusterIcon, createSessionPinIcon } from "@/lib/map/pins";
import { buildMapFitCoordinates, mapFitPadding, type SessionMapScope } from "@/lib/map/map-viewport-fit";
import { deriveMapBrowseLocation } from "@/lib/map/map-location-ui";

const RADIUS_OPTIONS = [5, 15, 25, 50, 100] as const;
type RadiusKm = (typeof RADIUS_OPTIONS)[number];
type WhenFilter = "any" | "today" | "tomorrow" | "week" | "weekend";
type DiscoveryMode = "discover" | "hosting";

const mapSearchSchema = z.object({
  mode: z.enum(["discover", "hosting"]).optional(),
  focus: z.string().optional(),
  radius: z.coerce.number().optional(),
  when: z.enum(["any", "today", "tomorrow", "week", "weekend"]).optional(),
  sport: z.string().optional(),
});

/**
 * Fullscreen premium session discovery map. Opens from the Sessions page
 * map button. Dark CartoDB tiles, emerald + gold pins, floating top
 * overlay (back, search, quick chips), pin tap → floating mini session
 * card, draggable bottom sheet of nearby results synced with the map
 * (search, sport chips, Active today toggle), infinite scroll inside
 * the sheet, polished loading/empty states, and graceful manual
 * location fallback when geolocation is denied or unavailable.
 */
export const Route = createFileRoute("/sessions/map")({
  validateSearch: (s) => mapSearchSchema.parse(s),
  // Public discovery stays open to guests. Hosted sessions are client-gated
  // until authBoot.authConfirmed, not a 900ms timeout that can falsely log
  // out a slow signed-in user. The host endpoint independently enforces auth.
  head: () => ({
    meta: [
      { title: "Discovery Map — ILWIR Sessions" },
      { name: "robots", content: "noindex, follow" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/discover" }],
  }),
  component: SessionsMapPage,
});

type Marker = {
  id: string;
  lat: number;
  lng: number;
  title: string;
  sportSlug?: string | null;
  hostId?: string | null;
  /** Occupancy tone: emerald=open, gold=filling, rose=last spots, neutral=unknown. */
  tone?: "open" | "filling" | "last" | "unknown";
  isJoinedOrHosted?: boolean;
  isHosted?: boolean;
};

const MAX_PERSONAL_MAP_SESSION_IDS = 100;
const EMPTY_PERSONAL_MAP_SESSION_IDS: ReadonlySet<string> = new Set();

function SessionsMapPage() {
  const navigate = useNavigate();
  // The control is labelled "Back to sessions" and must always land on the
  // sessions list — the generic referrer tracker could send it to whatever
  // tab opened the map (e.g. /library?mode=discover&radius=50).
  const goBack = useCallback(() => {
    navigate({ to: "/sessions" });
  }, [navigate]);
  const geo = useGeoStore();
  const origin = useDiscoveryOrigin();
  const setDiscoveryMode = useDiscoveryMode((s) => s.setMode);
  const { user, authConfirmed } = useAuth();
  const { reduced } = useMotionPreference();
  const search = useSearch({ from: "/sessions/map" });
  const [query, setQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [showCitySearch, setShowCitySearch] = useState(false);
  const [is3d, setIs3d] = useState(true);
  const [useLeafletFallback, setUseLeafletFallback] = useState(false);
  const [sportId, setSportId] = useState<string | null>(search.sport ?? null);
  const [when, setWhen] = useState<WhenFilter>(search.when ?? "any");
  const [radiusKm, setRadiusKm] = useState<RadiusKm>(
    (RADIUS_OPTIONS.find((r) => r === search.radius) ?? 25) as RadiusKm,
  );
  const [mode, setMode] = useState<DiscoveryMode>(search.mode ?? "discover");
  // Direct links and same-route navigation must update the visible mode too.
  // A local tab click does not alter the URL, but a changed route search does.
  useEffect(() => { setMode(search.mode ?? "discover"); }, [search.mode]);
  // Keep the selected public session on a post-login return, but never
  // accept an arbitrary external URL as an auth redirect destination.
  const hostingReturnPath = useMemo(
    () => `/sessions/map?mode=hosting${search.focus && isUUID(search.focus) ? `&focus=${encodeURIComponent(search.focus)}` : ""}`,
    [search.focus],
  );
  const hostingAccess = resolveHostingMapAccess(mode, user?.id, authConfirmed);
  useEffect(() => {
    if (hostingAccess !== "sign-in") return;
    navigate({ to: "/login", search: { redirect: hostingReturnPath } as never, replace: true });
  }, [hostingAccess, hostingReturnPath, navigate]);
  const [selection, setSelection] = useState<{ actorId: string | null; value: any } | null>(null);
  const selected = selection?.actorId === (user?.id ?? null) ? selection?.value : null;
  const setSelected = useCallback((value: any | null) => {
    setSelection(value ? { actorId: user?.id ?? null, value } : null);
  }, [user?.id]);
  const [sheetSnap, setSheetSnap] = useState<"peek" | "mid" | "full">("mid");
  // A city typed into the map is a *manual search centre*, not GPS. Never
  // store it in the device's last-known geolocation cache.
  const [manualPlace, setManualPlace] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const mapLat = manualPlace?.lat ?? origin.lat;
  const mapLng = manualPlace?.lng ?? origin.lng;
  const focusedForIdRef = useRef<string | null>(null);

  // Geolocation fallback flow:
  // 1) hydrate last-known location from localStorage so the map renders
  //    immediately without a permission prompt or empty state;
  // 2) only call `request()` when the user explicitly asks (button) or we
  //    have no cached fix at all and the browser can prompt silently after
  //    a short delay.
  useEffect(() => {
    // Hosting uses owned sessions regardless of location. Never prompt for
    // device GPS just to display the user's own hosted map.
    if (mode === "hosting") return;
    if (geo.status === "idle" || (geo.fromCache && geo.lastRequestedAt == null)) geo.request();
  }, [geo, mode]);

  const geoBlocked = geo.status === "denied" || geo.status === "unavailable";
  const geoReady = mapLat != null && mapLng != null;
  // A manually chosen city overrides the map's search centre, not the device
  // fix. Never advertise that a manual place is GPS or show its old region.
  const { shownBrowsePlace, browsingByGps } = deriveMapBrowseLocation(origin, manualPlace);
  const usingCachedLocation = browsingByGps && geo.fromCache;

  const { data: sports } = useSportsCatalog({ allowedOnly: true });

  // Map UI 'weekend' to backend 'week' (filtered to Fri/Sat/Sun client-side).
  const backendWhen: "any" | "today" | "tomorrow" | "week" = when === "weekend" ? "week" : when;

  const fetchNearby = useServerFn(listNearbySessions);
  const fetchHosted = useServerFn(listMyHostedMapSessions);
  const hostedQuery = useQuery({
    queryKey: ["session-map-hosted", user?.id ?? null],
    enabled: mode === "hosting" && Boolean(user?.id),
    staleTime: 30_000,
    queryFn: () => readForSessionActor(user?.id ?? null, () => fetchHosted({ data: {} })),
  });
  const { data, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: [
        "nearby-sessions-map",
        user?.id ?? null,
        { sportId, when, query, radiusKm, lat: mapLat, lng: mapLng },
      ],
      initialPageParam: null as string | null,
      // D5-F3: a read in flight when the signed-in account changed is a
      // discarded fetch, not a fault. Reporting it showed "Couldn't load
      // nearby sessions" over a map that was about to repopulate for the new
      // account, because authBoot notifies before React re-renders with the
      // new actor-scoped key.
      queryFn: async ({ pageParam }) => {
        try {
          return ((await readForSessionActor(user?.id ?? null, () => fetchNearby({
            data: {
              lat: mapLat,
              lng: mapLng,
              radius_km: radiusKm,
              sport_id: sportId,
              fee: "any",
              when: backendWhen,
              query: query || null,
              limit: 30,
              cursor: pageParam,
            },
          }))) as any) ?? { items: [], nextCursor: null };
        } catch (err) {
          if (isActorChangedError(err)) return { items: [], nextCursor: null };
          throw err;
        }
      },
      getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
      enabled: mode === "discover" && geoReady,
      placeholderData: (prev, previousQuery) => previousQuery?.queryKey[1] === (user?.id ?? null) ? prev : undefined,
      staleTime: 30_000,
    });

  const rawSessions = useMemo<any[]>(
    () => (data?.pages ?? []).flatMap((p: any) => p?.items ?? []),
    [data],
  );

  const sessions = useMemo<any[]>(() => {
    // Hosting is independent of public discovery radius/time/sport/GPS. Own
    // sessions are authorised server-side, including private or distant ones.
    if (mode === "hosting") {
      const own = ((hostedQuery.data as any)?.items ?? []) as any[];
      const term = query.trim().toLocaleLowerCase();
      return term ? own.filter((s) => String(s.title ?? "").toLocaleLowerCase().includes(term)) : own;
    }
    if (when === "weekend") {
      return rawSessions.filter((s: any) => {
        const d = new Date(s.start_at).getDay();
        return d === 5 || d === 6 || d === 0;
      });
    }
    return rawSessions;
  }, [rawSessions, mode, when, hostedQuery.data, query]);

  const toneFor = (s: any): Marker["tone"] => {
    const cap = Number(s.capacity ?? 0);
    const joined = s.joined_count;
    if (typeof joined !== "number") return "unknown";
    if (cap > 0) {
      const remaining = cap - joined;
      if (remaining > 0 && remaining <= 2) return "last";
      if (joined / cap >= 0.7) return "filling";
    }
    return "open";
  };

  const markers = useMemo<Marker[]>(() => {
    // T050 — the pure derivation owns the "has coordinates" filter; the route
    // only enriches the resulting pins with display-only fields.
    const byId = new Map(sessions.map((s: any) => [s.id, s]));
    return deriveMapMarkers(sessions).map((marker) => {
      const s: any = byId.get(marker.id);
      return {
        id: String(marker.id),
        lat: marker.lat,
        lng: marker.lng,
        title: String(marker.title ?? ""),
        sportSlug: s?.sports?.slug ?? null,
        hostId: s?.host_id ?? null,
        tone: toneFor(s),
        isHosted: mode === "hosting" && s?.host_id === user?.id,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, mode, user?.id]);

  // Mark only map sessions whose own participation row is confirmed. The
  // query selects the current user's session IDs/statuses only and stays
  // scoped to the nearby IDs already returned for this map. It runs beside
  // the map render; pending, failed, or oversized lookups leave neutral pins.
  const mapSessionIds = useMemo(() => markers.map((marker) => marker.id).sort(), [markers]);
  const ownMapParticipation = useQuery({
    queryKey: ["session-map-own-participation", user?.id ?? null, mapSessionIds],
    enabled: Boolean(user?.id) && mapSessionIds.length > 0 && mapSessionIds.length <= MAX_PERSONAL_MAP_SESSION_IDS,
    staleTime: 15_000,
    queryFn: async () => {
      const viewerId = user?.id;
      if (!viewerId) return new Set<string>();
      return (await readForSessionActor(viewerId, async () => {
        const { data: rows, error } = await supabase
          .from("session_participants")
          .select("session_id, status")
          .eq("user_id", viewerId)
          .in("session_id", mapSessionIds)
          .in("status", ["joined", "attended"])
          .limit(mapSessionIds.length + 1);
        if (error) throw error;
        if (!Array.isArray(rows) || rows.length > mapSessionIds.length) {
          throw new Error("Map participation lookup exceeded its session scope");
        }
        return new Set(
          rows
            .filter((row) => row.status === "joined" || row.status === "attended")
            .map((row) => row.session_id)
            .filter((sessionId): sessionId is string => mapSessionIds.includes(sessionId)),
        );
      })) ?? new Set<string>();
    },
  });
  const ownMapParticipationAvailable =
    Boolean(user?.id) &&
    mapSessionIds.length <= MAX_PERSONAL_MAP_SESSION_IDS &&
    ownMapParticipation.isSuccess &&
    !ownMapParticipation.isError;
  const ownMapSessionIds = ownMapParticipationAvailable
    ? ownMapParticipation.data ?? EMPTY_PERSONAL_MAP_SESSION_IDS
    : EMPTY_PERSONAL_MAP_SESSION_IDS;
  const visibleMarkers = useMemo(
    () => markers.map((marker) => ({
      ...marker,
      isJoinedOrHosted:
        marker.hostId === user?.id ||
        (ownMapParticipationAvailable && ownMapSessionIds.has(marker.id)),
    })),
    [markers, ownMapParticipationAvailable, ownMapSessionIds, user?.id],
  );

  // Auto-focus a session passed via ?focus=:id once results arrive.
  // Re-runs whenever the focus param changes (e.g. user navigates back from
  // /sessions/$sessionId with a different focus), centering the map and
  // opening the sheet for the right session every time.
  useEffect(() => {
    if (!search.focus) {
      focusedForIdRef.current = null;
      return;
    }
    if (focusedForIdRef.current === search.focus) return;
    if (sessions.length === 0) return;
    const hit = sessions.find((s: any) => s.id === search.focus);
    if (hit) {
      setSelected(hit);
      setSheetSnap("peek");
      focusedForIdRef.current = search.focus;
    }
  }, [search.focus, sessions]);

  const center = useMemo(() => {
    if (selected?.lat != null && selected?.lng != null) {
      return { lat: selected.lat, lng: selected.lng };
    }
    return { lat: mapLat ?? 3.139, lng: mapLng ?? 101.6869 };
  }, [mapLat, mapLng, selected?.lat, selected?.lng]);

  const filtersActive =
    mode === "discover" &&
    (query.trim().length > 0 ||
      sportId !== null ||
      when !== "any" ||
      radiusKm !== 25);
  const resetFilters = () => {
    setQuery("");
    setSportId(null);
    setWhen("any");
    setRadiusKm(25);
    setMode("discover");
  };

  // Server-side beforeLoad cannot see browser storage and TanStack may reuse
  // its result during hydration. Gate Hosted UI until a real user resolves,
  // not until the auth boot's ~900ms fallback (unknown is not anonymous).
  // Crucially this prevents "0 hosted sessions" being shown to guests.
  if (hostingAccess === "checking" || hostingAccess === "sign-in") {
    return (
      <div role="region" aria-label="Hosting map account access" data-testid="map-hosting-auth-gate" className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[#07120f] px-5 py-10 text-pearl">
        <section className="w-full max-w-sm rounded-3xl border border-gold/25 bg-[#0b1b16] p-6 shadow-[0_18px_52px_-23px_rgba(0,0,0,0.8)]">
          <div className="grid h-12 w-12 place-items-center rounded-2xl border border-gold/35 bg-gold/10 text-gold"><Crown className="h-6 w-6" aria-hidden /></div>
          <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight">Your hosting map</h1>
          <p className="mt-2 text-sm leading-relaxed text-pearl/80">
            {authConfirmed
              ? "Sign in to see sessions you host, even when they are private or outside your selected region."
              : "Checking your account before opening your hosted sessions…"}
          </p>
          <Link
            to="/login"
            search={{ redirect: hostingReturnPath } as never}
            className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-core px-4 text-sm font-bold text-onyx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            Sign in to view hosting
          </Link>
          <Link to="/sessions/map" search={{ mode: "discover" } as never}
            onClick={() => setMode("discover")}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-white/25 px-4 text-sm font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow">
            Explore public sessions
          </Link>
        </section>
      </div>
    );
  }

  return (
    /* T094 — mapOpen preset (src/lib/motion-presets.ts): the destination must
       be interactive within the FR-162 budget (≤250ms), and under reduced
       motion the map renders immediately with no transition (FR-163; the page
       itself is the persistent signal). */
    <motion.div
      className="fixed inset-0 z-[60] bg-onyx"
      initial={reduced ? false : { opacity: 0, scale: 1.04, filter: "blur(8px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0 }}
      transition={{ duration: dur.base, ease: ease.spring }}
    >
      {useLeafletFallback ? (
        <DarkLeafletMap
          center={center}
          markers={visibleMarkers}
          selectedId={selected?.id ?? null}
          fitScope={mode}
          onSelect={(id) => {
            const s = sessions.find((x: any) => x.id === id);
            if (s) {
              setSelected(s);
              setSheetSnap("peek");
            }
          }}
        />
      ) : (
        <MapLibreDiscoveryMap
          center={center}
          markers={visibleMarkers}
          selectedId={selected?.id ?? null}
          fitScope={mode}
          is3d={is3d}
          onFallbackToLeaflet={() => setUseLeafletFallback(true)}
          onSelect={(id) => {
            const s = sessions.find((x: any) => x.id === id);
            if (s) {
              setSelected(s);
              setSheetSnap("peek");
            }
          }}
        />
      )}

      {/* Top floating overlay: back, search, quick chips */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 px-3 pt-[max(env(safe-area-inset-top),12px)] sm:px-5">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back to sessions"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/20 bg-card/95 text-pearl shadow-lg backdrop-blur-md transition hover:border-gold/40 active:scale-[0.96]"
          >
            <ArrowLeft className="h-[18px] w-[18px]" />
          </button>
          <div className="group relative flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-white/20 bg-card/95 px-4 py-3 shadow-lg backdrop-blur-md focus-within:border-emerald-glow focus-within:ring-2 focus-within:ring-emerald-glow/25">
            <Search
              className="h-4 w-4 text-mist group-focus-within:text-emerald-glow"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={mode === "hosting" ? "Search your hosted sessions…" : "Search nearby…"}
              className="min-w-0 w-full bg-transparent text-sm font-medium text-pearl placeholder:text-pearl/65 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="grid min-h-8 min-w-8 place-items-center rounded-full text-pearl/75 hover:text-pearl"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Clear primary mode, with detailed filters available on demand. */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex w-fit gap-1 rounded-2xl border border-white/20 bg-card/95 p-1 shadow-lg">
          <ModeTab
            active={mode === "discover"}
            onClick={() => {
              haptic(8);
              setMode("discover");
              setSelected(null);
              setShowFilters(false);
              setQuery("");
            }}
            icon={<Radar className="h-3 w-3" />}
            label="Discover"
          />
          <ModeTab
            active={mode === "hosting"}
            onClick={() => {
              haptic(8);
              setMode("hosting");
              setSelected(null);
              setShowFilters(false);
              setShowCitySearch(false);
              setQuery("");
              setSheetSnap("mid");
            }}
            icon={<Crown className="h-3 w-3" />}
            label="Hosting"
          />
        </div>
        <div className="flex items-center gap-2">
          {!useLeafletFallback && (
            <button
              type="button"
              data-testid="map-3d-toggle"
              aria-pressed={is3d}
              aria-label={is3d ? "Switch to 2D overhead map" : "Switch to 3D tilted vector map"}
              onClick={() => {
                haptic(8);
                setIs3d((v) => !v);
              }}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-[12px] font-semibold shadow-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
                is3d
                  ? "border-emerald-glow/55 bg-emerald-glow/20 text-pearl"
                  : "border-white/20 bg-card/95 text-pearl hover:border-emerald-glow/50",
              )}
            >
              <Box className="h-3.5 w-3.5" aria-hidden />
              {is3d ? "3D" : "2D"}
            </button>
          )}
          {mode === "discover" && <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-controls="session-map-filters"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-card/95 px-3 text-[12px] font-semibold text-pearl shadow-lg transition hover:border-emerald-glow/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            Filters{filtersActive ? " · Active" : ""}
          </button>}
        </div>
        </div>
        {mode === "hosting" && (
          <div data-testid="host-map-scope" role="status" className="pointer-events-auto inline-flex w-fit max-w-full items-center gap-2 rounded-xl border border-gold/45 bg-card/95 px-3 py-2 text-[12px] font-semibold text-gold shadow-lg">
            <Crown className="h-4 w-4 shrink-0" aria-hidden />
            {hostedQuery.isLoading ? "Finding your hosted sessions…" : `${sessions.length} hosted ${sessions.length === 1 ? "session" : "sessions"} · All locations`}
          </div>
        )}
        {mode === "discover" && showFilters && (
        <div id="session-map-filters" data-testid="map-filter-panel" className="pointer-events-auto max-h-[min(48dvh,420px)] space-y-3 overflow-y-auto rounded-2xl border border-white/20 bg-card/95 p-3 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-semibold text-pearl">Refine your search</p>
          <button type="button" onClick={resetFilters} className="min-h-8 rounded-lg px-2 text-[11px] font-semibold text-emerald-200 hover:bg-white/10">Reset</button>
        </div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-pearl/75">When</p>
        {/* Time chips */}
        <div
          role="group"
          aria-label="Filter by time"
          className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {(
            [
              { v: "today", label: "Active today" },
              { v: "tomorrow", label: "Tomorrow" },
              { v: "week", label: "This week" },
              { v: "weekend", label: "Weekend" },
            ] as const
          ).map((t) => (
            <Chip
              key={t.v}
              active={when === t.v}
              onClick={() => {
                haptic(6);
                setWhen(when === t.v ? "any" : (t.v as WhenFilter));
              }}
              label={t.label}
              ariaLabel={`Filter sessions by ${t.label.toLowerCase()}${when === t.v ? ", currently selected" : ""}`}
            />
          ))}
        </div>

        <p className="text-[10px] font-semibold uppercase tracking-wider text-pearl/75">Distance</p>
        {/* Radius chips */}
        <div
          role="group"
          aria-label="Filter by radius"
          className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {RADIUS_OPTIONS.map((r) => (
            <Chip
              key={r}
              active={radiusKm === r}
              onClick={() => {
                haptic(6);
                setRadiusKm(r);
              }}
              label={`${r} km`}
              ariaLabel={`Search within ${r} kilometers${radiusKm === r ? ", currently selected" : ""}`}
            />
          ))}
        </div>

        <p className="text-[10px] font-semibold uppercase tracking-wider text-pearl/75">Sport</p>
        {/* Sport chips */}
        <div
          role="group"
          aria-label="Filter by sport"
          className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {sports?.slice(0, 8).map((s: any) => (
            <Chip
              key={s.id}
              active={sportId === s.id}
              onClick={() => {
                haptic(6);
                setSportId(sportId === s.id ? null : s.id);
              }}
              label={s.name}
              ariaLabel={`Filter by ${s.name}${sportId === s.id ? ", currently selected" : ""}`}
            />
          ))}
        </div>
        </div>
        )}

        {/* The origin must agree with Home and the Sessions list. Region coordinates
            are browsing centres, not the user's physical device position. */}
        {mode === "discover" && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            {browsingByGps ? (
              <span data-testid="map-device-gps-active" role="status" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-core/35 bg-card/95 px-3 text-[11px] font-semibold text-emerald-glow shadow-md">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Device GPS · active
              </span>
            ) : (
              <button
                type="button"
                onClick={() => { setManualPlace(null); setDiscoveryMode("device"); geo.request(); }}
                className="inline-flex min-h-11 max-w-[70vw] items-center gap-1.5 rounded-xl border border-gold/30 bg-card/95 px-3 text-[11px] font-semibold text-pearl shadow-md focus-visible:ring-2 focus-visible:ring-emerald-glow"
                aria-label={`Browsing around ${shownBrowsePlace}. Use device location instead`}
                data-testid="map-discovery-origin"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                <span className="truncate">{shownBrowsePlace} · Use GPS</span>
              </button>
            )}
            {/* City browsing is a voluntary override even with GPS enabled. */}
            <button
              type="button"
              onClick={() => setShowCitySearch((v) => !v)}
              aria-expanded={showCitySearch}
              className="inline-flex min-h-11 items-center rounded-xl border border-white/20 bg-card/95 px-3 text-[11px] font-semibold text-pearl shadow-md focus-visible:ring-2 focus-visible:ring-emerald-glow"
            >
              {showCitySearch ? "Close city" : "Choose city"}
            </button>
          </div>
        )}

        {/* Cached location pill — offers an explicit refresh that prompts only when the user wants it. */}
        {mode === "discover" && usingCachedLocation && !geoBlocked && (
          <button
            type="button"
            onClick={() => {
              haptic(8);
              geo.request();
            }}
            className="pointer-events-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--surface-glass)] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist backdrop-blur-xl hairline-soft hover:text-pearl"
            aria-label="Refresh to use my current location"
          >
            <MapPin className="h-3 w-3" aria-hidden="true" />
            Using last known · refresh
          </button>
        )}

        {/* Geolocation denied/unavailable banner with manual fallback */}
        {mode === "discover" && showCitySearch && (
          <ManualLocationBanner gpsUnavailable={geoBlocked} onPick={(lat, lng, label) => {
            setManualPlace({ lat, lng, label });
            setShowCitySearch(false);
          }} />
        )}
        {mode === "discover" && manualPlace && (
          <span className="pointer-events-auto inline-flex rounded-full border border-emerald-core/30 bg-background/90 px-3 py-1.5 text-[11px] font-semibold text-emerald-glow">
            Searching around {manualPlace.label} · selected place
          </span>
        )}
      </div>

      {/* Premium preview sheet for tapped marker */}
      <SelectedSessionSheet
        session={selected}
        geo={origin.source === "gps" && origin.lat != null && origin.lng != null ? { lat: origin.lat, lng: origin.lng } : null}
        radiusKm={radiusKm}
        currentUserId={user?.id ?? null}
        onClose={() => setSelected(null)}
      />

      {/* Bottom sheet — synced with map filters, infinite scroll, polished states */}
      <BottomSheet
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        sessions={sessions}
        isLoading={mode === "hosting" ? (!user?.id || hostedQuery.isLoading) : isLoading}
        isError={mode === "hosting" ? hostedQuery.isError : isError}
        onRetry={() => { if (mode === "hosting") void hostedQuery.refetch(); else void refetch(); }}
        isFetchingNextPage={mode === "discover" && isFetchingNextPage}
        hasNextPage={mode === "discover" && !!hasNextPage}
        onLoadMore={() => { if (mode === "discover") void fetchNextPage(); }}
        onPickPin={(s) => {
          setSelected(s);
        }}
        filtersActive={filtersActive}
        onResetFilters={resetFilters}
        geoReady={mode === "hosting" || geoReady}
        geoBlocked={mode === "discover" && geoBlocked}
        browsePlace={shownBrowsePlace}
        onChooseCity={() => { setShowCitySearch(true); setSheetSnap("peek"); }}
        hostingMode={mode === "hosting"}
        unmappedHostedCount={mode === "hosting" ? sessions.length - hostedMapLocations(sessions).length : 0}
        hostedTruncated={mode === "hosting" && Boolean((hostedQuery.data as any)?.truncated)}
        hostingSearchActive={mode === "hosting" && query.trim().length > 0}
        hostedTotalCount={mode === "hosting" ? ((hostedQuery.data as any)?.items?.length ?? 0) : 0}
        onClearHostedSearch={() => setQuery("")}
      />
      </motion.div>
  );
}

function ModeTab({
  active,
  onClick,
  icon,
  label,
}: {
  active?: boolean;
  onClick?: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] transition active:scale-[0.96]",
        active
          ? "bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] text-onyx glow-emerald-sm"
          : "text-mist hover:text-pearl",
      )}
    >
      {icon}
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
      hour12: true,
      weekday: "short",
    });
  } catch {
    return "";
  }
}

/**
 * Explicit manual city chooser, available whether the device GPS is granted
 * or unavailable. City coordinates are only the browse/search centre.
 * Uses Nominatim search with preset city fallbacks.
 */
function ManualLocationBanner({ onPick, gpsUnavailable }: { onPick: (lat: number, lng: number, label: string) => void; gpsUnavailable: boolean }) {
  const [city, setCity] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    const q = city.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`,
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as Array<{ lat: string; lon: string }>;
      const hit = json[0];
      if (!hit) {
        setError("No place matched that name.");
        return;
      }
      const lat = Number(hit.lat), lng = Number(hit.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error("Invalid location");
      onPick(lat, lng, q);
    } catch {
      setError("Couldn't look that up. Try a different city.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="pointer-events-auto rounded-2xl border border-white/25 bg-card/95 p-4 shadow-2xl backdrop-blur-md">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-core/10 text-emerald-glow">
          {gpsUnavailable ? <MapPinOff className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-pearl">{gpsUnavailable ? "Location is off" : "Choose a city"}</p>
          <p className="mt-0.5 text-[11px] text-mist">
            {gpsUnavailable
              ? "Type a city to browse without turning GPS on, or use a suggested place below."
              : "Browse another city without changing your device location."}
          </p>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
        className="mt-2 flex items-center gap-2"
      >
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="e.g. Singapore"
          aria-label="City"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/25 bg-secondary px-3.5 text-[14px] text-pearl placeholder:text-pearl/65 focus:outline-none focus:ring-2 focus:ring-emerald-glow"
        />
        <button
          type="submit"
          disabled={searching || !city.trim()}
          className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-xl bg-emerald-core text-onyx disabled:opacity-50"
          aria-label="Find city"
        >
          {searching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Search className="h-3.5 w-3.5" />
          )}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {DEFAULT_CITIES.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onPick(c.lat, c.lng, c.label)}
            className="min-h-10 rounded-lg border border-white/20 bg-secondary px-3 text-[11px] font-semibold text-pearl hover:border-gold/50"
          >
            {c.label}
          </button>
        ))}
      </div>
      {error && <p className="mt-1.5 text-[11px] text-rose-400/90">{error}</p>}
    </div>
  );
}

const DEFAULT_CITIES: Array<{ label: string; lat: number; lng: number }> = [
  { label: "Singapore", lat: 1.3521, lng: 103.8198 },
  { label: "Kuala Lumpur", lat: 3.139, lng: 101.6869 },
  { label: "Jakarta", lat: -6.2088, lng: 106.8456 },
];

/** Dark luxury Leaflet map. Lazy-imports leaflet on the client only. */
function DarkLeafletMap({
  center,
  markers,
  selectedId,
  fitScope,
  onSelect,
}: {
  center: { lat: number; lng: number };
  markers: Marker[];
  selectedId: string | null;
  fitScope: SessionMapScope;
  onSelect: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const [tileProvider, setTileProvider] = useState<MapTileProvider>("carto-dark");

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    (async () => {
      if (!ref.current) return;
      const L = (await import("leaflet")).default;
      await import("leaflet/dist/leaflet.css");
      // Marker clustering keeps the map responsive even with hundreds of
      // nearby pins by collapsing dense clusters into a single circle.
      await import("leaflet.markercluster");
      await import("leaflet.markercluster/dist/MarkerCluster.css");
      await import("leaflet.markercluster/dist/MarkerCluster.Default.css");
      if (cancelled || !ref.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current, {
          zoomControl: false,
          attributionControl: false,
          // Cheaper compositor — Leaflet uses transform-only panning when on.
          preferCanvas: true,
        }).setView([center.lat, center.lng], 13);
        createBaseLayer(L, { onProviderChange: setTileProvider }).addTo(mapRef.current);
      } else {
        mapRef.current.setView([center.lat, center.lng], mapRef.current.getZoom());
      }
      if (layerRef.current) {
        mapRef.current.removeLayer(layerRef.current);
        layerRef.current = null;
      }
      const cluster = (L as any).markerClusterGroup({
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        disableClusteringAtZoom: 17,
        maxClusterRadius: 56,
        chunkedLoading: true,
        chunkInterval: 32,
        chunkDelay: 16,
        iconCreateFunction: (c: any) => {
          return createSessionClusterIcon(L, c.getChildCount());
        },
      });
      layerRef.current = cluster;
      markers.forEach((m) => {
        const mk = L.marker([m.lat, m.lng], {
          title: m.title || "Session",
          alt: m.title || "Session",
          icon: createSessionPinIcon(L, {
            title: m.title || "Session",
            sportSlug: m.sportSlug,
            tone: m.tone,
            selected: m.id === selectedId,
            isJoinedOrHosted: m.isJoinedOrHosted,
            isHosted: m.isHosted,
          }),
        });
        mk.on("click", () => onSelect(m.id));
        mk.bindTooltip(m.title, { direction: "top", offset: [0, -8] });
        cluster.addLayer(mk);
      });
      cluster.addTo(mapRef.current);
      // R100: mobile map tiles rendered while discover sessions ~9km from
      // the region centre had NO visible pins at 320–535px, even though the
      // list had two rows. Frame real session pins in the uncovered portion
      // above the bottom sheet. Discover includes the honest GPS/region origin;
      // Hosting fits ONLY the owner's global venues. Focused pin wins.
      const fitPoints = buildMapFitCoordinates(fitScope, center, markers, selectedId);
      if (fitPoints.length > 0) {
        const mapSize = mapRef.current.getSize();
        mapRef.current.fitBounds(L.latLngBounds(fitPoints), {
          ...mapFitPadding(mapSize.x, mapSize.y),
          maxZoom: 14,
          animate: false,
        });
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
  }, [center.lat, center.lng, JSON.stringify(markers), selectedId, fitScope]);

  return (
    <>
      <div
        ref={ref}
        role="region"
        aria-label="Session discovery map"
        className={"absolute inset-0 h-full w-full ilwir-dark-map ilwir-map-provider-" + tileProvider}
      />
      <div className="pointer-events-none absolute bottom-1 right-2 z-[400] select-none rounded bg-onyx/80 px-2 py-0.5 text-[9px] backdrop-blur-sm">
          {tileProvider === "mapbox" && <span>© Mapbox · </span>}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto underline text-pearl/80 hover:text-pearl"
        >
          © OpenStreetMap contributors
        </a>
          {tileProvider === "carto-dark" && <span> · © CARTO</span>}
      </div>
    </>
  );
}

/** Draggable bottom sheet with three snap points + infinite scroll. */
function BottomSheet({
  snap,
  onSnapChange,
  sessions,
  isLoading,
  isError,
  onRetry,
  isFetchingNextPage,
  hasNextPage,
  onLoadMore,
  onPickPin,
  filtersActive,
  onResetFilters,
  geoReady,
  geoBlocked,
  browsePlace,
  onChooseCity,
  hostingMode,
  unmappedHostedCount,
  hostedTruncated,
  hostingSearchActive,
  hostedTotalCount,
  onClearHostedSearch,
}: {
  snap: "peek" | "mid" | "full";
  onSnapChange: (s: "peek" | "mid" | "full") => void;
  sessions: any[];
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  onLoadMore: () => void;
  onPickPin: (s: any) => void;
  filtersActive: boolean;
  onResetFilters: () => void;
  geoReady: boolean;
  geoBlocked: boolean;
  browsePlace: string;
  onChooseCity: () => void;
  hostingMode: boolean;
  unmappedHostedCount: number;
  hostedTruncated: boolean;
  hostingSearchActive: boolean;
  hostedTotalCount: number;
  onClearHostedSearch: () => void;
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

  // Infinite-scroll sentinel inside the scrollable content.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!sentinelRef.current || !hasNextPage || isFetchingNextPage) return;
    const el = sentinelRef.current;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore();
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, onLoadMore, sessions.length]);

  const showWaitingForLocation = !geoReady && !geoBlocked;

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
      className="absolute inset-x-0 bottom-0 z-[15] overflow-hidden rounded-t-3xl border-t border-white/20 bg-card/[0.97] shadow-[0_-18px_44px_-18px_rgba(0,0,0,0.72)] backdrop-blur-lg"
    >
      <button
        type="button"
        onClick={() => onSnapChange(snap === "peek" ? "mid" : snap === "mid" ? "full" : "peek")}
        className="flex min-h-14 w-full flex-col items-center justify-center pt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        aria-label={hostingMode ? "Toggle my hosted sessions list" : "Toggle nearby list"}
      >
        <span className="h-1 w-10 rounded-full bg-mist/40" aria-hidden />
        <span className="mt-2 text-[12px] font-bold tracking-[0.06em] text-pearl">
          {hostingMode ? "My hosted sessions" : "Nearby sessions"} · {sessions.length}
        </span>
      </button>
      <div className="mt-3 h-[calc(100%-56px)] overflow-y-auto px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        {hostingMode && unmappedHostedCount > 0 && (
          <p role="status" data-testid="host-map-missing-venue" className="mb-2 rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[12px] leading-snug text-pearl">
            {unmappedHostedCount} hosted {unmappedHostedCount === 1 ? "session has" : "sessions have"} no map coordinates. {unmappedHostedCount === 1 ? "It is" : "They are"} listed below; set a venue location to show {unmappedHostedCount === 1 ? "its pin" : "their pins"}.
          </p>
        )}
        {hostedTruncated && (
          <p role="status" className="mb-2 text-[12px] text-gold">Showing the first 200 upcoming hosted sessions.</p>
        )}
        {showWaitingForLocation ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl bg-card/60"
                style={{ animationDelay: `${i * 80}ms` }}
              />
            ))}
            <p className="pt-2 text-center text-[11px] uppercase tracking-[0.18em] text-mist">
              Locating you…
            </p>
          </div>
        ) : isLoading && sessions.length === 0 ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl bg-card/60"
                style={{ animationDelay: `${i * 80}ms` }}
              />
            ))}
          </div>
        ) : isError && sessions.length === 0 ? (
          <div className="grid place-items-center px-4 py-12 text-center">
            <p className="font-display text-base font-semibold text-pearl">
              {hostingMode ? "Couldn't load hosted sessions" : "Couldn't load nearby sessions"}
            </p>
            <p className="mt-1 max-w-xs text-[12px] text-mist">
              Your connection blinked. Tap retry to try again.
            </p>
            <button
              type="button"
              onClick={() => onRetry?.()}
              className="mt-4 inline-flex rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] px-5 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx glow-emerald-sm"
            >
              Retry
            </button>
          </div>
        ) : sessions.length === 0 ? (
          hostingMode ? (
            <div data-testid="host-map-empty" className="grid place-items-center px-4 py-12 text-center">
              <Crown className="h-9 w-9 text-gold" aria-hidden />
              <p className="mt-3 font-display text-base font-semibold text-pearl">
                {hostingSearchActive && hostedTotalCount > 0 ? "No hosted sessions match this search" : "No active or upcoming hosted sessions"}
              </p>
              <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-pearl/75">
                {hostingSearchActive && hostedTotalCount > 0
                  ? "Try a different session title, or clear the search to see all your hosted games."
                  : "Sessions you host appear here, even when they're outside your region or marked private."}
              </p>
              {hostingSearchActive && hostedTotalCount > 0 ? (
                <button type="button" onClick={onClearHostedSearch} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-core px-4 text-[12px] font-bold text-onyx">
                  Clear search
                </button>
              ) : (
                <Link to="/sessions/new" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-core px-4 text-[12px] font-bold text-onyx">
                  Host a session
                </Link>
              )}
            </div>
          ) : <EmptyMapState
            filtersActive={filtersActive}
            onResetFilters={onResetFilters}
            geoBlocked={geoBlocked && !geoReady}
            browsePlace={browsePlace}
            onChooseCity={onChooseCity}
          />
        ) : (
          <ul className="space-y-2">
            {sessions.map((s) => (
              <li
                key={s.id}
                className="relative"
                style={{ contentVisibility: "auto", containIntrinsicSize: "78px" }}
              >
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId: s.id }}
                  className="block w-full rounded-2xl bg-card/60 p-3 text-left transition hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                  aria-label={`Open ${s.title}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 font-display text-sm font-semibold text-pearl">
                        {s.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-mist">
                        {hostingMode && <span className="inline-flex items-center gap-1 font-semibold text-gold"><Crown className="h-3 w-3" aria-hidden /> Host</span>}
                        <span className="text-emerald-glow">{s.sports?.name ?? "Session"}</span>
                        <span>{formatTime(s.start_at)}</span>
                        {hostingMode && hostedMapLocations([s]).length === 0 && <span className="text-amber-200">Location not mapped</span>}
                        {s.distance_km != null && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {s.distance_km.toFixed(1)} km
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Users2 className="h-3 w-3" />
                          {s.joined_count ?? "—"}/{s.capacity ?? "—"}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-mist" />
                  </div>
                </Link>
                {/* Tap the small map icon to preview on the map without leaving */}
                {s.lat != null && s.lng != null && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPickPin(s);
                      onSnapChange("peek");
                    }}
                    aria-label={`Show ${s.title} on map`}
                    className="absolute right-10 top-2 grid min-h-11 min-w-11 place-items-center rounded-xl bg-card/80 text-pearl hairline-soft hover:text-emerald-glow focus-visible:ring-2 focus-visible:ring-emerald-glow"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
            <div
              ref={sentinelRef}
              className="flex h-12 items-center justify-center"
              aria-live="polite"
              aria-busy={isFetchingNextPage}
            >
              {isFetchingNextPage ? (
                <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-mist">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Loading more
                </span>
              ) : !hasNextPage && sessions.length > 0 ? (
                <span className="text-[10px] uppercase tracking-[0.3em] text-mist">
                  End of list
                </span>
              ) : null}
            </div>
          </ul>
        )}
      </div>
    </motion.div>
  );
}

function EmptyMapState({
  filtersActive,
  onResetFilters,
  geoBlocked,
  browsePlace,
  onChooseCity,
}: {
  filtersActive: boolean;
  onResetFilters: () => void;
  geoBlocked: boolean;
  browsePlace: string;
  onChooseCity: () => void;
}) {
  if (geoBlocked) {
    return (
      <div className="grid place-items-center px-4 py-12 text-center">
        <p className="font-display text-base font-semibold text-pearl">
          Set a location to discover sessions
        </p>
        <p className="mt-1 max-w-xs text-[12px] text-mist">
          Choose a city to browse sessions without granting GPS permission.
        </p>
        <button type="button" onClick={onChooseCity} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-core px-5 text-[12px] font-bold text-onyx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow">
          Choose city
        </button>
      </div>
    );
  }
  if (filtersActive) {
    return (
      <div className="grid place-items-center px-4 py-12 text-center">
        <span
          aria-hidden
          className="mb-3 h-10 w-10 rounded-full bg-emerald-core/10 ring-1 ring-emerald-glow/30 [animation:pulse_2.4s_ease-in-out_infinite]"
        />
        <p className="font-display text-base font-semibold text-pearl">
          Your radar is narrow right now.
        </p>
        <p className="mt-1 max-w-xs text-[12px] text-mist">
          Try 25 km, a different sport, or clear your time filters to widen the search.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-4 inline-flex rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] px-5 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx glow-emerald-sm"
        >
          Reset filters
        </button>
      </div>
    );
  }
  return (
    <div className="grid place-items-center px-4 py-12 text-center">
      <span
        aria-hidden
        className="mb-3 h-10 w-10 rounded-full bg-emerald-core/10 ring-1 ring-emerald-glow/30 [animation:pulse_2.4s_ease-in-out_infinite]"
      />
      <p className="font-display text-base font-semibold text-pearl">
        No sessions found while browsing {browsePlace}.
      </p>
      <p className="mt-1 max-w-xs text-[12px] text-mist">
        This is your selected search area, not necessarily your device location. Choose another city, widen the radius, or host a session.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onChooseCity} className="inline-flex min-h-11 items-center rounded-xl border border-gold/40 bg-gold/10 px-4 text-[12px] font-bold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          Choose another city
        </button>
        <Link
          to="/sessions/new"
          className="inline-flex min-h-11 items-center rounded-xl bg-emerald-core px-4 text-[12px] font-bold text-onyx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        >
          Host a session
        </Link>
      </div>
    </div>
  );
}

/**
 * Premium preview sheet shown when a marker is tapped. Displays only
 * verified server fields (sport, real start_at, distance from real geo,
 * joined/capacity, host) plus a deterministic AI recommendation line so
 * we never hallucinate weekday or time-of-day. Quick Open routes to the
 * full session detail; users can also share/dismiss the sheet.
 */
function SelectedSessionSheet({
  session,
  geo,
  radiusKm,
  currentUserId,
  onClose,
}: {
  session: any | null;
  geo: { lat: number; lng: number } | null;
  radiusKm: number;
  currentUserId: string | null;
  onClose: () => void;
}) {
  const facts = useMemo(() => {
    if (!session || session.joined_count == null) return null;
    try {
      return getSessionFacts(session as any, {
        geo,
        radiusKm,
        joined: session.joined_count,
        friendsJoined: 0,
      });
    } catch {
      return null;
    }
  }, [session, geo, radiusKm]);

  const aiLine = useMemo(() => (facts ? deterministicReason(facts) : null), [facts]);

  // Live participation: realtime joined count + the caller's own status,
  // so the capacity row and the primary CTA always reflect the latest
  // state without a manual refresh.
  const part = useSessionParticipation({
    // Shared isUUID guard prevents non-UUID ids from triggering PostgREST 400s.
    sessionId: isUUID(session?.id) ? session!.id : null,
    hostId: session?.host_id ?? null,
    joinedSeed: session?.joined_count ?? null,
    capacitySeed: session ? Number(session.capacity ?? 0) : null,
  });

  if (!session) return null;

  const cap = part.total || Number(session.capacity ?? 0);
  const joined = part.joined;
  const remaining = cap > 0 && joined !== null ? Math.max(0, cap - joined) : null;
  const lastSpots = remaining != null && remaining > 0 && remaining <= 2;
  const almostFull = cap > 0 && joined !== null && joined / cap >= 0.7 && !lastSpots;
  const isMine = part.isHost;
  const alreadyJoined = part.myStatus === "joined" || part.myStatus === "attended";
  const onWaitlist = part.myStatus === "waitlist";
  const startDate = (() => {
    try {
      return new Date(session.start_at);
    } catch {
      return null;
    }
  })();
  const dateLabel = startDate
    ? startDate.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })
    : "";
  const timeLabel = startDate
    ? startDate.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true })
    : "";

  const primaryLabel = isMine
    ? "Manage session"
    : alreadyJoined
      ? "View your spot"
      : onWaitlist
        ? "View waitlist status"
        : joined === null
          ? "View session"
          : remaining === 0
          ? "Join waitlist"
          : "Join now";
  const primaryHash = isMine || alreadyJoined || onWaitlist || joined === null ? undefined : "join";
  const primaryAria = `${primaryLabel} for ${session.title}`;

  return (
    <AnimatePresence>
      {session && (
        <>
          <motion.button
            type="button"
            aria-label="Close session preview"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[18] bg-onyx/40 backdrop-blur-[2px]"
          />
          <motion.div
            role="dialog"
            aria-label={`${session.title} preview`}
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={transitions.springSoft}
            className="absolute inset-x-3 bottom-3 z-[19] overflow-hidden rounded-3xl bg-[var(--surface-glass)] backdrop-blur-md hairline-soft shadow-[0_28px_70px_-22px_rgba(0,0,0,0.75)]"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-emerald-glow/60 to-transparent"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full bg-card/70 text-mist hairline-soft hover:text-pearl"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>

            <div className="space-y-3 p-4 pt-5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-emerald-core/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                  {session.sports?.name ?? "Session"}
                </span>
                {isMine && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
                    <Crown className="h-3 w-3" aria-hidden="true" /> Hosting
                  </span>
                )}
                {alreadyJoined && !isMine && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-core/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" /> You're in
                  </span>
                )}
                {onWaitlist && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                    On waitlist
                  </span>
                )}
                {lastSpots && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-rose-300">
                    <Flame className="h-3 w-3" /> {remaining} left
                  </span>
                )}
                {almostFull && (
                  <span className="rounded-full bg-gold/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
                    Almost full
                  </span>
                )}
                {session.min_skill && session.min_skill !== "any" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-card/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-mist hairline-soft">
                    <ShieldCheck className="h-3 w-3" /> {session.min_skill}
                  </span>
                )}
              </div>

              <h2 className="pr-8 font-display text-lg font-bold leading-tight text-pearl">
                {session.title}
              </h2>

              {session.venue_name && (
                <p className="flex items-start gap-1.5 text-[12px] text-mist">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
                  <span className="line-clamp-2">
                    {session.venue_name}
                    {session.venue_address ? ` · ${session.venue_address}` : ""}
                  </span>
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <SheetMeta
                  icon={<CalendarDays className="h-3.5 w-3.5" />}
                  label={dateLabel || "—"}
                />
                <SheetMeta icon={<Clock className="h-3.5 w-3.5" />} label={timeLabel || "—"} />
                <SheetMeta
                  icon={<Users2 className="h-3.5 w-3.5" />}
                  label={joined === null ? "Capacity unavailable" : `${joined}/${cap || "—"} joined`}
                  hint={
                    remaining != null
                      ? `${remaining} spot${remaining === 1 ? "" : "s"} left`
                      : undefined
                  }
                />
                <SheetMeta
                  icon={<MapPin className="h-3.5 w-3.5" />}
                  label={
                    session.distance_km != null
                      ? `${Number(session.distance_km).toFixed(1)} km away`
                      : "Distance unknown"
                  }
                />
              </div>

              {(session.host_name || session.host_avatar_url) && (
                <div className="flex items-center gap-2.5 rounded-2xl bg-card/50 p-2.5 hairline-soft">
                  {session.host_avatar_url ? (
                    <img
                      src={session.host_avatar_url}
                      alt=""
                      className="h-8 w-8 rounded-full object-cover ring-1 ring-emerald-glow/40"
                      loading="lazy"
                    />
                  ) : (
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-core/15 text-[11px] font-bold text-emerald-glow">
                      {(session.host_name ?? "H").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Hosted by</p>
                    <p className="truncate text-[13px] font-semibold text-pearl">
                      {session.host_name ?? "Host"}
                    </p>
                  </div>
                </div>
              )}

              {aiLine && (
                <p className="flex items-start gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-core/10 to-gold/5 p-2.5 text-[12px] text-pearl/90 hairline-soft">
                  <DiamondIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
                  <span>{aiLine}</span>
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId: session.id }}
                  onClick={() => haptic(8)}
                  aria-label={`Quick open ${session.title} details`}
                  className="flex-1 rounded-full bg-card/70 px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-mist hairline-soft transition hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-onyx"
                >
                  Quick Open
                </Link>
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId: session.id }}
                  hash={primaryHash}
                  onClick={() => haptic(12)}
                  aria-label={primaryAria}
                  aria-busy={!part.loaded}
                  className="inline-flex flex-[2] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx glow-emerald-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-onyx"
                >
                  {primaryLabel}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function SheetMeta({ icon, label, hint }: { icon: React.ReactNode; label: string; hint?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-2xl bg-card/50 p-2.5 hairline-soft">
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[12px] font-semibold text-pearl">{label}</p>
        {hint && (
          <p className="truncate text-[10px] uppercase tracking-[0.18em] text-mist">{hint}</p>
        )}
      </div>
    </div>
  );
}
