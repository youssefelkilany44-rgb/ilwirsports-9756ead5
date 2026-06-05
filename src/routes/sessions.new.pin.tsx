import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Crosshair,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  Satellite,
  Search,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { VenueMapPicker } from "@/components/sessions/VenueMapPicker";
import { addHostVenueFn, searchVenuesFn } from "@/lib/venues.functions";
import { useGeoStore, haversine } from "@/lib/geo";
import { formatDistance, formatDriveTime } from "@/lib/venues-utils";
import { track } from "@/lib/analytics";
import { copyTextWithFallback } from "@/lib/clipboard";

/**
 * Premium Drop-Pin flow.
 *
 * Layout (mobile-first):
 *   ┌─ Header: back · "Drop pin" · GPS chip (accuracy, city, last update)
 *   ├─ Search address bar
 *   ├─ Nearby sport venues (horizontal cards) — pick instead of pinning
 *   ├─ Map (≈55–65vh) with center crosshair + Locate-me + recenter
 *   ├─ Sticky selected-location card (address, coords, distance, accuracy,
 *   │   nearest landmark)
 *   └─ Sticky Continue CTA
 */
export const Route = createFileRoute("/sessions/new/pin")({
  component: DropPinPage,
});

type Handoff = {
  path: string;
  sportId: string | null;
  sportSlug: string | null;
  name: string;
};

const MAP_FAILURE_TOAST_ID = "venue-pin-map-failure";
const MAP_RETRY_TOAST_ID = "venue-pin-map-retry";

type MapReinitCycle = {
  retryKey: number;
  startedAt: number;
  triggeredBy: "initial" | "retry";
  hadFailure: boolean;
  ended: boolean;
  failureReported: boolean;
};

function readHandoff(): Handoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem("ilwir.pinReturnTo");
    return raw ? (JSON.parse(raw) as Handoff) : null;
  } catch {
    return null;
  }
}

async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
    { headers: { "Accept-Language": "en" } },
  );
  if (!res.ok) throw new Error(`Reverse geocode failed (${res.status})`);
  const data = await res.json();
  return data?.display_name ?? null;
}

function formatAgo(ts: number | null): string {
  if (!ts) return "—";
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.round(m / 60)}h ago`;
}

function DropPinPage() {
  const router = useRouter();
  const addHost = useServerFn(addHostVenueFn);
  const search = useServerFn(searchVenuesFn);

  const userLat = useGeoStore((s) => s.lat);
  const userLng = useGeoStore((s) => s.lng);
  const accuracy = useGeoStore((s) => s.accuracy);
  const confidence = useGeoStore((s) => s.confidence);
  const lastUpdated = useGeoStore((s) => s.lastUpdated);
  const area = useGeoStore((s) => s.area);
  const geoStatus = useGeoStore((s) => s.status);
  const requestGeo = useGeoStore((s) => s.request);
  const setGeo = useGeoStore((s) => s.set);

  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [pin, setPin] = useState<{
    lat: number | null;
    lng: number | null;
    address: string | null;
  }>({ lat: null, lng: null, address: null });
  const [saving, setSaving] = useState(false);
  const [mapRetryKey, setMapRetryKey] = useState(0);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailureMessage, setMapFailureMessage] = useState<string | null>(null);
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);
  const reinitCycleRef = useRef<MapReinitCycle | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const programmaticMoveRef = useRef(false);
  const centerFrameRef = useRef<number | null>(null);
  const satelliteLayerRef = useRef<any>(null);
  const [mapMode, setMapMode] = useState<"dark" | "satellite">("dark");
  const [geocoding, setGeocoding] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [geocodeRetryKey, setGeocodeRetryKey] = useState(0);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [, forceTick] = useState(0);
  const debugPin = (import.meta.env?.DEV ?? false) as boolean;
  const [showDebugOverlay, setShowDebugOverlay] = useState(debugPin);
  const [debugCopied, setDebugCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (centerFrameRef.current != null) window.cancelAnimationFrame(centerFrameRef.current);
    };
  }, []);

  useEffect(() => {
    const h = readHandoff();
    setHandoff(h);
    setName(h?.name ?? "");
    track("venues.pin_route_opened", { sport_id: h?.sportId ?? null });
    requestGeo();
    const id = window.setInterval(() => forceTick((n) => n + 1), 15_000);
    return () => window.clearInterval(id);
  }, [requestGeo]);

  // Reverse-geocode the selected pin so the card always shows an address.
  // Debounced so rapid map pans don't stack outdated network calls — only the
  // final coordinate after the user pauses panning is resolved.
  useEffect(() => {
    if (pin.lat == null || pin.lng == null) return;
    if (pin.address) {
      setGeocoding(false);
      return;
    }
    let cancelled = false;
    const lat = pin.lat;
    const lng = pin.lng;
    setGeocoding(true);
    setLocationError(null);
    if (debugPin) console.debug("[pin] reverseGeocode scheduled", { lat, lng });
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      if (debugPin) console.debug("[pin] reverseGeocode →", { lat, lng });
      reverseGeocode(lat, lng)
        .then((addr) => {
          if (cancelled) return;
          if (debugPin) console.debug("[pin] reverseGeocode ←", { lat, lng, addr });
          if (!addr) {
            setLocationError("Address lookup returned no readable result for this pin.");
            return;
          }
          setPin((cur) =>
            cur.lat === lat && cur.lng === lng && !cur.address
              ? { ...cur, address: addr }
              : cur,
          );
        })
        .catch((error) => {
          if (cancelled) return;
          if (debugPin) console.debug("[pin] reverseGeocode failed", { lat, lng, error });
          setLocationError("Address lookup failed. Your coordinates are still selected.");
        })
        .finally(() => {
          if (!cancelled) setGeocoding(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pin.lat, pin.lng, pin.address, geocodeRetryKey, debugPin]);

  // Emit a pin-selected analytics event whenever the user drops/moves the pin.
  const lastPinTrackRef = useRef<string | null>(null);
  useEffect(() => {
    if (pin.lat == null || pin.lng == null) return;
    const key = `${pin.lat.toFixed(5)},${pin.lng.toFixed(5)}`;
    if (lastPinTrackRef.current === key) return;
    lastPinTrackRef.current = key;
    track("venues.pin_route_pin_selected", {
      lat: pin.lat,
      lng: pin.lng,
      has_address: !!pin.address,
      distance_km:
        userLat != null && userLng != null
          ? haversine(userLat, userLng, pin.lat, pin.lng)
          : null,
      gps_accuracy_m: accuracy,
      gps_confidence: confidence,
    });
  }, [pin.lat, pin.lng, pin.address, userLat, userLng, accuracy, confidence]);

  function finishReinitCycle(success: boolean, error?: unknown) {
    const cycle = reinitCycleRef.current;
    if (!cycle || cycle.ended) return;
    cycle.ended = true;
    const endedAt = Date.now();
    track("venues.pin_route_leaflet_reinit_finished", {
      route: "/sessions/new/pin",
      retry_key: cycle.retryKey,
      triggered_by: cycle.triggeredBy,
      started_at: cycle.startedAt,
      ended_at: endedAt,
      duration_ms: endedAt - cycle.startedAt,
      success,
      mounted_after_retry: cycle.triggeredBy === "retry" && success,
      had_failure: cycle.hadFailure,
      current_url: window.location.href,
      error_message: error instanceof Error ? error.message : error ? String(error) : null,
      stack_trace: error instanceof Error ? error.stack ?? null : null,
    });
  }

  function markMapFailure(error: unknown, phase: "timeout" | "init_error") {
    const cycle = reinitCycleRef.current;
    if (cycle?.failureReported) return;
    if (cycle) cycle.hadFailure = true;
    if (cycle) cycle.failureReported = true;
    finishReinitCycle(false, error);
    const message = "The map did not finish loading. Retry to open it again.";
    setMapFailed(true);
    setMapReady(false);
    setMapFailureMessage(message);
    toast.error(message, {
      id: MAP_FAILURE_TOAST_ID,
      duration: Infinity,
      action: { label: "Retry map", onClick: retryMap },
    });
    track("venues.pin_route_map_failed", {
      route: "/sessions/new/pin",
      retry_key: mapRetryKey,
      phase,
      duration_ms: cycle ? Date.now() - cycle.startedAt : null,
      current_url: window.location.href,
      error_message: error instanceof Error ? error.message : String(error),
      stack_trace: error instanceof Error ? error.stack ?? null : null,
    });
  }

  useEffect(() => {
    const startedAt = Date.now();
    const triggeredBy = mapRetryKey > 0 ? "retry" : "initial";
    reinitCycleRef.current = {
      retryKey: mapRetryKey,
      startedAt,
      triggeredBy,
      hadFailure: mapFailed,
      ended: false,
      failureReported: false,
    };
    setMapReady(false);
    setMapFailed(false);
    setMapFailureMessage(null);
    track("venues.pin_route_leaflet_reinit_started", {
      route: "/sessions/new/pin",
      retry_key: mapRetryKey,
      triggered_by: triggeredBy,
      started_at: startedAt,
      previous_failure: mapFailed,
      current_url: window.location.href,
    });
    const timer = window.setTimeout(() => {
      if (!document.querySelector(".leaflet-container")) {
        markMapFailure(new Error("Leaflet container did not mount before watchdog timeout"), "timeout");
      }
    }, 3500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRetryKey]);

  useEffect(() => {
    if (!mapFailed) return;
    const id = window.setTimeout(() => retryButtonRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [mapFailed]);

  function retryMap() {
    toast.dismiss(MAP_FAILURE_TOAST_ID);
    setMapFailed(false);
    setMapReady(false);
    setMapFailureMessage(null);
    toast.message("Retrying map…", { id: MAP_RETRY_TOAST_ID, duration: 1200 });
    setMapRetryKey((k) => k + 1);
  }

  // Nearby venues for the sport — server-side narrow by country/city when
  // available, then haversine-sort + take 5. Reused for "nearest landmark".
  const { data: nearbyData } = useQuery({
    enabled: !!handoff?.sportId,
    queryKey: ["pin-nearby", handoff?.sportId, area ?? null],
    queryFn: async () => {
      const res = await search({
        data: {
          sportId: handoff!.sportId!,
          q: "",
          limit: 80,
        } as any,
      });
      return res?.venues ?? [];
    },
    staleTime: 60_000,
  });

  const nearby = useMemo(() => {
    const list = (nearbyData ?? []) as any[];
    if (!list.length) return [];
    const origin = pin.lat != null && pin.lng != null
      ? { lat: pin.lat, lng: pin.lng }
      : userLat != null && userLng != null
        ? { lat: userLat, lng: userLng }
        : null;
    return list
      .filter((v) => v.lat != null && v.lng != null)
      .map((v) => ({
        ...v,
        distance_km: origin ? haversine(origin.lat, origin.lng, v.lat, v.lng) : null,
      }))
      .sort((a, b) => (a.distance_km ?? 9e9) - (b.distance_km ?? 9e9))
      .slice(0, 8);
  }, [nearbyData, userLat, userLng, pin.lat, pin.lng]);

  const nearestLandmark = nearby[0] ?? null;
  const queryLower = query.trim().toLowerCase();

  // Live venue search across the country/global venue DB. Fires after the
  // user types ≥2 chars so suggestions appear immediately (Sportizza → all
  // Sportizza locations) and the search box never feels empty.
  const { data: searchResultsData, isFetching: searchLoading } = useQuery({
    enabled: !!handoff?.sportId && queryLower.length >= 2,
    queryKey: ["pin-search", handoff?.sportId, queryLower],
    queryFn: async () => {
      const res = await search({
        data: {
          sportId: handoff!.sportId!,
          q: query.trim(),
          limit: 12,
        } as any,
      });
      return (res?.venues ?? []) as any[];
    },
    staleTime: 30_000,
  });

  const searchResults = useMemo(() => {
    const list = (searchResultsData ?? []) as any[];
    if (!list.length) return [] as any[];
    const origin =
      userLat != null && userLng != null ? { lat: userLat, lng: userLng } : null;
    return list
      .filter((v) => v.lat != null && v.lng != null)
      .map((v) => ({
        ...v,
        distance_km: origin ? haversine(origin.lat, origin.lng, v.lat, v.lng) : null,
      }));
  }, [searchResultsData, userLat, userLng]);

  const filteredNearby = useMemo(() => {
    if (queryLower) return [] as any[];
    return nearby.slice(0, 6);
  }, [nearby, queryLower]);

  const hasSelection = pin.lat != null && pin.lng != null;
  const nearbyCount = nearby.length;

  const distanceResult = useMemo(() => {
    if (userLat == null || userLng == null || pin.lat == null || pin.lng == null) {
      return { km: null as number | null, error: null as string | null };
    }
    try {
      const km = haversine(userLat, userLng, pin.lat, pin.lng);
      if (!Number.isFinite(km)) throw new Error("Distance was not finite");
      return { km, error: null };
    } catch {
      return {
        km: null,
        error: "Distance could not be calculated from the current GPS fix.",
      };
    }
  }, [userLat, userLng, pin.lat, pin.lng]);
  const distanceKm = distanceResult.km;
  const locationStatus = geocoding
    ? "resolving"
    : locationError || distanceResult.error
      ? "error"
      : hasSelection
        ? "ready"
        : "idle";
  const activeVenueSection = queryLower
    ? "search"
    : hasSelection
      ? "drop-pin"
      : nearbyCount > 0
        ? "nearby"
        : "manual";

  function selectCoordinates(
    lat: number,
    lng: number,
    source: "pan" | "locate" | "recenter" | "map" = "map",
    address: string | null = null,
  ) {
    setLocationError(null);
    setMapCenter({ lat, lng });
    setPin((cur) =>
      cur.lat != null &&
      cur.lng != null &&
      Math.abs(cur.lat - lat) < 1e-6 &&
      Math.abs(cur.lng - lng) < 1e-6 &&
      cur.address === address
        ? cur
        : { lat, lng, address },
    );
    if (debugPin) console.debug("[pin] selectCoordinates", { source, lat, lng, address });
  }

  function locateMe() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Location not available on this device");
      track("venues.pin_route_gps_locate", {
        outcome: "unavailable",
        gps_confidence: confidence,
        gps_accuracy_m: accuracy,
      });
      return;
    }
    const startedAt = Date.now();
    track("venues.pin_route_locate_me_tapped", {});
    requestGeo();
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const lat = p.coords.latitude;
        const lng = p.coords.longitude;
        setGeo(lat, lng);
        programmaticMoveRef.current = true;
        try {
          const m = mapInstanceRef.current;
          if (m) m.setView([lat, lng], Math.max(m.getZoom?.() ?? 14, 15));
        } catch {}
        selectCoordinates(lat, lng, "locate");
        track("venues.pin_route_gps_locate", {
          outcome: "success",
          lat,
          lng,
          gps_accuracy_m: p.coords.accuracy ?? null,
          duration_ms: Date.now() - startedAt,
        });
      },
      (err) => {
        toast.error("Couldn't read your location");
        track("venues.pin_route_gps_locate", {
          outcome: "error",
          error_code: err?.code ?? null,
          error_message: err?.message ?? null,
          duration_ms: Date.now() - startedAt,
        });
      },
      { enableHighAccuracy: true, timeout: 8_000, maximumAge: 5_000 },
    );
  }

  function pickNearby(v: any) {
    track("venues.pin_route_nearby_selected", {
      venue_id: v.id,
      sport_id: handoff?.sportId ?? null,
      distance_km: v.distance_km ?? null,
    });
    try {
      sessionStorage.setItem(
        "ilwir.pendingPinVenue",
        JSON.stringify({
          id: v.id,
          name: v.name,
          address: v.address ?? null,
          city: v.city ?? null,
          lat: v.lat,
          lng: v.lng,
          sport_slugs: v.sport_slugs ?? (handoff?.sportSlug ? [handoff.sportSlug] : []),
        }),
      );
      sessionStorage.removeItem("ilwir.pinReturnTo");
    } catch {}
    toast.success(`${v.name} selected`);
    goBack();
  }

  function goBack() {
    if (handoff?.path) {
      router.navigate({ to: handoff.path as any });
    } else {
      router.history.back();
    }
  }

  async function confirm() {
    track("venues.pin_route_continue_clicked", {
      sport_id: handoff?.sportId ?? null,
      has_pin: pin.lat != null && pin.lng != null,
      has_address: !!pin.address,
      lat: pin.lat,
      lng: pin.lng,
      distance_km: distanceKm,
      gps_accuracy_m: accuracy,
      gps_confidence: confidence,
    });
    if (!handoff?.sportId) {
      toast.error("Sport context lost — re-open from the venue picker");
      return;
    }
    if (name.trim().length < 2) {
      toast.error("Give this spot a short name");
      return;
    }
    if (pin.lat == null || pin.lng == null) {
      toast.error("Drop a pin first or pick a nearby venue");
      return;
    }
    setSaving(true);
    try {
      const res = await addHost({
        data: {
          name: name.trim(),
          address: pin.address ?? null,
          city: null,
          lat: pin.lat,
          lng: pin.lng,
          maps_link: `https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`,
          sportId: handoff.sportId,
        },
      });
      const venue = res.venue as any;
      try {
        sessionStorage.setItem(
          "ilwir.pendingPinVenue",
          JSON.stringify({
            id: venue.id,
            name: venue.name,
            address: venue.address ?? null,
            city: venue.city ?? null,
            lat: pin.lat,
            lng: pin.lng,
            sport_slugs: handoff.sportSlug ? [handoff.sportSlug] : venue.sport_slugs ?? [],
          }),
        );
        sessionStorage.removeItem("ilwir.pinReturnTo");
      } catch {}
      track("venues.pin_route_confirmed", {
        sport_id: handoff.sportId,
        has_address: !!pin.address,
        distance_km: distanceKm,
      });
      toast.success("Venue saved");
      goBack();
    } catch (e: any) {
      toast.error(e?.message || "Could not save venue");
    } finally {
      setSaving(false);
    }
  }

  // GPS chip metadata
  const gpsTone =
    confidence === "precise"
      ? "text-emerald-glow border-emerald-core/40 bg-emerald-core/10"
      : confidence === "approximate"
        ? "text-amber-300 border-amber-300/30 bg-amber-300/10"
        : confidence === "cached"
          ? "text-sky-300 border-sky-300/30 bg-sky-300/10"
          : "text-muted-foreground border-white/10 bg-white/[0.04]";
  const gpsLabel =
    geoStatus === "loading"
      ? "Locating…"
      : confidence === "precise"
        ? "GPS locked"
        : confidence === "approximate"
          ? "Approximate"
          : confidence === "cached"
            ? "Cached"
            : "No GPS";
  const accuracyLabel = accuracy != null ? `±${Math.round(accuracy)} m` : null;

  const canConfirm =
    hasSelection && name.trim().length >= 2 && !saving && !!handoff?.sportId;

  async function handleMapReady(map: any) {
    mapInstanceRef.current = map;
    const syncMapCenter = () => {
      if (centerFrameRef.current != null) return;
      centerFrameRef.current = window.requestAnimationFrame(() => {
        centerFrameRef.current = null;
        const c = map.getCenter();
        setMapCenter({ lat: c.lat, lng: c.lng });
      });
    };
    syncMapCenter();
    map.on("move", syncMapCenter);
    // Free exploration: panning the map updates the visible center only.
    // Selection requires an explicit "Drop pin here" tap so the user
    // stays in full control (Apple Maps / Airbnb pattern).
    map.on("moveend", () => {
      const c = map.getCenter();
      setMapCenter({ lat: c.lat, lng: c.lng });
      programmaticMoveRef.current = false;
    });
    finishReinitCycle(true);
    toast.dismiss(MAP_FAILURE_TOAST_ID);
    toast.dismiss(MAP_RETRY_TOAST_ID);
    setMapReady(true);
    setMapFailed(false);
    setMapFailureMessage(null);
  }

  function recenterMap() {
    const m = mapInstanceRef.current;
    if (!m || userLat == null || userLng == null) {
      toast.message("Locating you first…");
      requestGeo();
      return;
    }
    programmaticMoveRef.current = true;
    try {
      m.setView([userLat, userLng], Math.max(m.getZoom?.() ?? 14, 15));
      setMapCenter({ lat: userLat, lng: userLng });
    } catch {}
  }

  function dropPinHere() {
    const m = mapInstanceRef.current;
    const c = m?.getCenter ? m.getCenter() : mapCenter;
    if (!c) return;
    const lat = (c as any).lat;
    const lng = (c as any).lng;
    track("venues.pin_route_drop_pin_clicked", { lat, lng });
    selectCoordinates(lat, lng, "map");
  }

  async function toggleMapMode() {
    const m = mapInstanceRef.current;
    if (!m) return;
    const L = (await import("leaflet")).default;
    if (mapMode === "dark") {
      if (!satelliteLayerRef.current) {
        satelliteLayerRef.current = L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          { maxZoom: 19, attribution: "Tiles © Esri" },
        );
      }
      satelliteLayerRef.current.addTo(m);
      setMapMode("satellite");
    } else {
      satelliteLayerRef.current?.remove();
      setMapMode("dark");
    }
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col bg-[hsl(var(--background))] ilwir-pin-route mode-${mapMode}`}
    >
      {/* Luxury dark-tint for OSM tiles, scoped to this route only.
          Static-premium per ILWIR motion policy: no looping pulses/glows. */}
      <style>{`
        .ilwir-pin-route.mode-dark .leaflet-tile {
          filter: brightness(0.55) contrast(1.15) saturate(0.75) hue-rotate(170deg) invert(0.92);
        }
        .ilwir-pin-route.mode-satellite .leaflet-tile { filter: none; }
        .ilwir-pin-route .leaflet-container { background: #05070A; }
      `}</style>

      {/* ───── Premium GPS Hero ───── */}
      <header className="relative px-4 pt-[max(env(safe-area-inset-top),14px)] pb-3 bg-gradient-to-b from-black/85 via-black/55 to-transparent">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goBack}
            className="h-11 w-11 grid place-items-center rounded-full bg-black/55 backdrop-blur-xl border border-white/10 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)] hover:bg-black/75 active:scale-95 transition"
            aria-label="Back to venue picker"
            data-testid="venue-pin-back"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-[0.22em] text-emerald-glow/80 font-semibold">
              Drop a pin
            </p>
            <h1 className="font-display text-[17px] font-bold text-pearl leading-tight tracking-tight">
              Pick your location
            </h1>
          </div>
          <button
            type="button"
            onClick={() => requestGeo()}
            data-testid="venue-pin-gps-chip"
            aria-label={`GPS status: ${gpsLabel}${accuracyLabel ? `, accuracy ${accuracyLabel}` : ""}. Tap to refresh.`}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] backdrop-blur-xl shadow-[0_4px_16px_-6px_rgba(0,0,0,0.6)] ${gpsTone}`}
          >
            <Satellite className="h-3 w-3" aria-hidden="true" />
            {gpsLabel}
          </button>
        </div>

        {/* GPS Hero Card */}
        <div className="mt-3 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.06] via-white/[0.03] to-transparent backdrop-blur-xl p-3.5 shadow-[0_10px_30px_-12px_rgba(0,0,0,0.7)] relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full blur-3xl"
            style={{ background: "oklch(0.68 0.16 158 / 0.18)" }}
          />
          <div className="relative flex items-start gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-core/15 border border-emerald-core/30 text-emerald-glow shrink-0 shadow-[inset_0_0_12px_rgba(16,185,129,0.18)]">
              <Navigation className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                You are near
              </p>
              <p className="text-[15px] font-semibold text-pearl truncate" data-testid="venue-pin-city">
                {area ?? (userLat != null ? `${userLat.toFixed(3)}, ${userLng?.toFixed(3)}` : "Location unknown")}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                {accuracyLabel && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-glow shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                    Accuracy {accuracyLabel}
                  </span>
                )}
                <span>Updated {formatAgo(lastUpdated)}</span>
              </div>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground" data-testid="venue-pin-step">
            {hasSelection
              ? "Step 3 of 3 — name it & continue"
              : nearbyCount
                ? "Step 1 of 3 — pick a nearby venue, or drop a pin"
                : "Step 1 of 3 — drop a pin or use your location"}
          </p>
        </div>

        {(geoStatus === "denied" || geoStatus === "unavailable") && (
          <p
            role="status"
            className="mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-[11px] text-amber-200"
            data-testid="venue-pin-gps-fallback"
          >
            GPS unavailable — drop a pin manually on the map or pick a nearby venue.
          </p>
        )}

        {/* SR-only live region announcing GPS + selected address changes. */}
        <p className="sr-only" role="status" aria-live="polite" data-testid="venue-pin-sr-status">
          GPS {gpsLabel}
          {accuracyLabel ? `, accuracy ${accuracyLabel}` : ""}.
          {pin.lat != null && pin.lng != null
            ? ` Selected ${pin.address ?? `coordinates ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`}.`
            : " No location selected."}
        </p>

        {/* Search bar */}
        <div className="mt-3 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/40 backdrop-blur-xl px-3 py-2.5 focus-within:border-emerald-core/50 focus-within:shadow-[0_0_0_3px_rgba(16,185,129,0.12)] transition">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search venue, address, or landmark"
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
            aria-label="Search venue or address"
          />
        </div>
      </header>

      {/* ───── Search suggestions (live) ───── */}
      {queryLower.length >= 2 && (
        <section
          aria-label="Search results"
          className="px-4 pt-2 pb-3 border-b border-white/5"
          data-testid="venue-pin-search-results"
        >
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {searchLoading ? "Searching…" : `Results for “${query.trim()}”`}
            </p>
            {!searchLoading && (
              <span className="text-[10px] text-muted-foreground">{searchResults.length} match{searchResults.length === 1 ? "" : "es"}</span>
            )}
          </div>
          {searchResults.length === 0 && !searchLoading ? (
            <p className="text-[12px] text-muted-foreground">
              No venues match yet. Keep typing, or drop a pin on the map below.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {searchResults.slice(0, 6).map((v: any) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => pickNearby(v)}
                  data-testid="venue-pin-search-card"
                  className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:border-emerald-core/40 hover:bg-emerald-core/[0.05] active:scale-[0.99] transition px-3 py-2.5 flex items-center gap-3"
                >
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-core/15 border border-emerald-core/25 text-emerald-glow shrink-0">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-pearl truncate">{v.name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {[v.address, v.city].filter(Boolean).join(" · ") || "Tap to use"}
                    </p>
                  </div>
                  {v.distance_km != null && (
                    <span className="text-[11px] text-emerald-glow font-semibold shrink-0">
                      {formatDistance(v.distance_km)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ───── Nearby venues strip (priority before the map) ───── */}
      {filteredNearby.length > 0 && (
        <section
          aria-label="Nearby venues for this sport"
          className="px-4 pt-2 pb-3 border-b border-white/5"
        >
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-gold" aria-hidden="true" />
              Nearby venues
            </p>
            <span className="text-[10px] text-muted-foreground">{nearbyCount} found</span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto -mx-4 px-4 snap-x snap-mandatory scrollbar-none">
            {filteredNearby.map((v: any) => (
              <button
                key={v.id}
                type="button"
                onClick={() => pickNearby(v)}
                data-testid="venue-pin-nearby-card"
                className="snap-start shrink-0 w-[220px] text-left rounded-2xl border border-white/10 bg-white/[0.03] hover:border-emerald-core/40 active:scale-[0.98] transition p-3"
              >
                <div className="flex items-start gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-core/15 border border-emerald-core/25 text-emerald-glow shrink-0">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-pearl truncate">{v.name}</p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {v.address ?? v.city ?? "Tap to use"}
                    </p>
                    {v.distance_km != null && (
                      <p className="mt-1 text-[10px] text-emerald-glow font-semibold">
                        {formatDistance(v.distance_km)} away
                      </p>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ───── Map (luxury dark, floating controls, glowing crosshair/beacon) ───── */}
      <div className="flex-1 min-h-0 relative">
        {!mapReady && !mapFailed && (
          <div
            className="absolute inset-0 z-[5] grid place-items-center bg-background/80"
            data-testid="venue-pin-map-loading"
          >
            <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-core" aria-hidden="true" />
              Loading map…
            </div>
          </div>
        )}
        <VenueMapPicker
          key={mapRetryKey}
          retryKey={mapRetryKey}
          chromeless
          className="relative h-full w-full overflow-hidden"
          mapClassName="absolute inset-0 z-0 h-full w-full"
          hintClassName="sr-only"
          value={{ lat: pin.lat, lng: pin.lng, address: pin.address }}
          onChange={(v) =>
            selectCoordinates(v.lat, v.lng, "map", v.address ?? null)
          }
          onReady={handleMapReady}
          onInitError={(error) => {
            markMapFailure(error, "init_error");
          }}
        />

        {/* Subtle top/bottom vignettes for depth */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/40 to-transparent z-[4]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent z-[4]"
        />

        {/* Fixed center crosshair — always visible. Map moves, pin tracks the center. */}
        {mapReady && (
          <div
            className="pointer-events-none absolute inset-0 z-[6] grid place-items-center"
            aria-hidden="true"
            data-testid="venue-pin-crosshair"
          >
            <div className="relative">
              <span className="absolute inset-0 -m-5 rounded-full border border-emerald-core/20" />
              <span className="absolute inset-0 -m-3 rounded-full border border-emerald-core/40 shadow-[0_0_24px_rgba(16,185,129,0.35)]" />
              <Crosshair className="relative h-12 w-12 text-emerald-glow drop-shadow-[0_4px_16px_rgba(16,185,129,0.65)]" />
              <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-2 w-2 rounded-full bg-emerald-glow shadow-[0_0_12px_rgba(52,211,153,1)]" />
              <span className="absolute -bottom-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/75 backdrop-blur-md px-3 py-1 text-[10px] font-medium text-pearl border border-white/10 shadow-lg">
                {hasSelection ? "Move map to adjust pin" : "Pan map to position pin"}
              </span>
            </div>
          </div>
        )}

        {/* Floating control cluster — Locate Me · Recenter · Layer toggle */}
        {mapReady && (
          <div className="absolute right-4 top-4 z-[7] flex flex-col gap-2">
            <button
              type="button"
              onClick={locateMe}
              data-testid="venue-pin-locate-me"
              aria-label="Use my current location"
              className="h-12 w-12 grid place-items-center rounded-full bg-black/70 backdrop-blur-md border border-emerald-core/30 text-emerald-glow shadow-[0_8px_24px_-8px_rgba(16,185,129,0.5)] hover:bg-black/85 active:scale-95 transition"
            >
              <Navigation className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={recenterMap}
              data-testid="venue-pin-recenter"
              aria-label="Recenter map on me"
              className="h-12 w-12 grid place-items-center rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-pearl shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)] hover:bg-black/85 active:scale-95 transition"
            >
              <LocateFixed className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleMapMode}
              data-testid="venue-pin-layer-toggle"
              aria-label={mapMode === "dark" ? "Switch to satellite view" : "Switch to dark map"}
              aria-pressed={mapMode === "satellite"}
              className={`h-12 w-12 grid place-items-center rounded-full backdrop-blur-md border shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)] hover:bg-black/85 active:scale-95 transition ${
                mapMode === "satellite"
                  ? "bg-emerald-core/20 border-emerald-core/50 text-emerald-glow"
                  : "bg-black/70 border-white/15 text-pearl"
              }`}
            >
              {mapMode === "satellite" ? (
                <Satellite className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Layers className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        )}

        {/* Always-visible GPS status panel — bottom-left of the map */}
        {mapReady && (
          <div
            className="absolute left-4 bottom-4 z-[7] flex items-center gap-2 rounded-2xl border border-white/10 bg-black/70 backdrop-blur-md px-3 py-2 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)]"
            data-testid="venue-pin-gps-panel"
            role="status"
            aria-label={`GPS ${gpsLabel}${accuracyLabel ? `, accuracy ${accuracyLabel}` : ""}${distanceKm != null ? `, ${formatDistance(distanceKm)} from you` : ""}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                confidence === "precise"
                  ? "bg-emerald-glow shadow-[0_0_10px_rgba(52,211,153,0.9)]"
                  : confidence === "approximate" || confidence === "cached"
                    ? "bg-amber-300"
                    : "bg-muted-foreground"
              }`}
            />
            <div className="text-[10px] leading-tight text-pearl">
              <p className="font-semibold uppercase tracking-[0.14em]">{gpsLabel}</p>
              <p className="text-muted-foreground">
                {accuracyLabel ?? "—"}
                {distanceKm != null && <span> · {formatDistance(distanceKm)} away</span>}
              </p>
            </div>
          </div>
        )}

        {mapReady && debugPin && (
          <div className="absolute left-4 top-4 z-[7] flex flex-col items-start gap-1">
            <button
              type="button"
              onClick={() => setShowDebugOverlay((v) => !v)}
              data-testid="venue-pin-debug-toggle"
              className="rounded-full border border-white/10 bg-black/75 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-emerald-glow backdrop-blur-md"
            >
              {showDebugOverlay ? "Hide debug" : "Show debug"}
            </button>
            {showDebugOverlay && (
              <div
                className="max-w-[240px] rounded-2xl border border-white/10 bg-black/75 px-3 py-2 font-mono text-[10px] leading-relaxed text-pearl shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)] backdrop-blur-md"
                data-testid="venue-pin-debug-overlay"
                aria-label="Location picker debug overlay"
              >
                <p className="font-sans text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                  Picker debug
                </p>
                <p data-testid="venue-pin-debug-center">
                  center {mapCenter ? `${mapCenter.lat.toFixed(5)}, ${mapCenter.lng.toFixed(5)}` : "—"}
                </p>
                <p data-testid="venue-pin-debug-selected">
                  selected {hasSelection ? `${pin.lat!.toFixed(5)}, ${pin.lng!.toFixed(5)}` : "—"}
                </p>
                <p data-testid="venue-pin-debug-distance">
                  distance {distanceKm != null ? formatDistance(distanceKm) : distanceResult.error ? "error" : "—"}
                </p>
                <p data-testid="venue-pin-debug-section">section {activeVenueSection}</p>
                <p data-testid="venue-pin-debug-status">status {locationStatus}</p>
                <button
                  type="button"
                  data-testid="venue-pin-debug-copy"
                  onClick={async () => {
                    const payload = JSON.stringify(
                      {
                        center: mapCenter,
                        selected:
                          pin.lat != null && pin.lng != null
                            ? { lat: pin.lat, lng: pin.lng, address: pin.address }
                            : null,
                        distance_km: distanceKm,
                        section: activeVenueSection,
                        status: locationStatus,
                        error: locationError ?? distanceResult.error ?? null,
                        ts: new Date().toISOString(),
                      },
                      null,
                      2,
                    );
                    const ok = await copyTextWithFallback(payload);
                    setDebugCopied(ok);
                    if (ok) window.setTimeout(() => setDebugCopied(false), 1500);
                    else toast.error("Copy failed — select the overlay text manually.");
                  }}
                  className="mt-1.5 w-full rounded-md border border-emerald-glow/40 bg-emerald-glow/10 px-2 py-1 font-sans text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-glow hover:bg-emerald-glow/20"
                >
                  {debugCopied ? "Copied ✓" : "Copy debug info"}
                </button>
              </div>
            )}
          </div>
        )}



        {mapFailed && (
          <div
            className="absolute inset-0 z-[10] grid place-items-center bg-background/90 px-6"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="venue-pin-map-fallback-title"
            aria-describedby="venue-pin-map-fallback-desc"
            data-testid="venue-pin-map-fallback"
          >
            <div className="max-w-sm rounded-2xl border border-border bg-card p-5 text-center shadow-emerald-soft">
              <MapPin className="mx-auto h-8 w-8 text-emerald-core" aria-hidden="true" />
              <p id="venue-pin-map-fallback-title" className="mt-3 text-sm font-semibold text-foreground">
                Map did not load
              </p>
              <p id="venue-pin-map-fallback-desc" className="mt-1 text-xs text-muted-foreground" aria-live="assertive">
                {mapFailureMessage ?? "Retry the fullscreen map. Your session draft is still safe."}
              </p>
              <button
                ref={retryButtonRef}
                type="button"
                onClick={retryMap}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-core px-4 py-2 text-xs font-semibold text-black outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                data-testid="venue-pin-map-retry"
                aria-label="Retry loading fullscreen map"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry map
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ───── Sticky glass selected-location card + premium CTA ───── */}
      <div
        className="relative z-10 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)] bg-gradient-to-t from-black/95 via-black/85 to-transparent border-t border-white/5 space-y-2.5"
        data-session-action-bar
        data-testid="venue-pin-selected-card"
        aria-live="polite"
      >
        <div
          data-location-status={locationStatus}
          className={`relative overflow-hidden rounded-2xl border p-3.5 backdrop-blur-xl transition ${
            hasSelection
              ? "border-emerald-core/40 bg-gradient-to-br from-emerald-core/[0.10] via-emerald-core/[0.04] to-transparent shadow-[0_12px_36px_-12px_rgba(16,185,129,0.45)]"
              : "border-white/10 bg-white/[0.03]"
          }`}
        >
          {hasSelection && (
            <div
              aria-hidden
              className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full blur-3xl"
              style={{ background: "oklch(0.68 0.16 158 / 0.22)" }}
            />
          )}
          <div className="relative flex items-start gap-3">
            <span
              className={`grid h-11 w-11 place-items-center rounded-2xl shrink-0 ${
                hasSelection
                  ? "bg-emerald-core/20 border border-emerald-core/40 text-emerald-glow shadow-[inset_0_0_12px_rgba(16,185,129,0.25)]"
                  : "bg-white/[0.06] border border-white/10 text-muted-foreground"
              }`}
            >
              {locationStatus === "error" ? (
                <AlertCircle className="h-5 w-5" />
              ) : hasSelection ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <MapPin className="h-5 w-5" />
              )}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                {hasSelection ? "Selected location" : "No location yet"}
              </p>
              {pin.address ? (
                <p className="text-[14px] font-semibold text-pearl truncate">{pin.address}</p>
              ) : geocoding && hasSelection ? (
                <p
                  className="text-[14px] font-semibold text-pearl/70 truncate"
                  aria-live="polite"
                  data-testid="venue-pin-address-loading"
                >
                  Resolving address<span className="inline-block animate-pulse">…</span>
                </p>
              ) : (
                <p className="text-[14px] font-semibold text-pearl truncate">
                  {hasSelection ? "Pinned location" : "Tap the map or pick a venue above"}
                </p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                {hasSelection && (
                  <span data-testid="venue-pin-coords" className="font-mono">
                    {pin.lat!.toFixed(5)}, {pin.lng!.toFixed(5)}
                  </span>
                )}
                {distanceKm != null && (
                  <span className="text-emerald-glow font-semibold">
                    {formatDistance(distanceKm)} · {formatDriveTime(distanceKm)}
                  </span>
                )}
                {accuracyLabel && <span>GPS {accuracyLabel}</span>}
                {nearbyCount > 0 && (
                  <span>{nearbyCount} venue{nearbyCount === 1 ? "" : "s"} nearby</span>
                )}
              </div>
              {hasSelection && (locationError || distanceResult.error) && (
                <div
                  role="alert"
                  className="mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-[11px] text-amber-100"
                  data-testid="venue-pin-location-error"
                >
                  <p>{locationError ?? distanceResult.error}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setLocationError(null);
                      if (pin.lat != null && pin.lng != null) {
                        setPin((cur) => ({ ...cur, address: null }));
                        setGeocodeRetryKey((n) => n + 1);
                      }
                      if (distanceResult.error) requestGeo();
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-glow"
                    data-testid="venue-pin-location-retry"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Retry
                  </button>
                </div>
              )}
              {hasSelection && nearestLandmark && (
                <p className="mt-1 text-[11px] text-muted-foreground truncate">
                  Near <span className="text-pearl">{nearestLandmark.name}</span>
                  {nearestLandmark.distance_km != null && (
                    <span> · {formatDistance(nearestLandmark.distance_km)}</span>
                  )}
                </p>
              )}
            </div>
          </div>

          {hasSelection && (
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name this spot (e.g. The corner court)"
              aria-label="Venue name"
              className="relative mt-3 w-full h-11 rounded-xl bg-black/40 border border-white/10 px-3 text-sm text-pearl placeholder:text-muted-foreground outline-none focus:border-emerald-core/60 focus:shadow-[0_0_0_3px_rgba(16,185,129,0.12)] transition"
            />
          )}
        </div>

        <button
          type="button"
          disabled={!canConfirm}
          onClick={confirm}
          data-testid="venue-pin-confirm"
          aria-label={
            !hasSelection
              ? "Drop a pin to continue"
              : name.trim().length < 2
                ? "Add a name to continue"
                : "Continue and add venue"
          }
          aria-busy={saving || undefined}
          className="w-full h-[52px] rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow text-black text-sm font-bold tracking-tight flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_12px_32px_-8px_rgba(16,185,129,0.55)] hover:shadow-[0_16px_40px_-8px_rgba(16,185,129,0.7)] active:scale-[0.99] transition"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          )}
          {!hasSelection
            ? "Drop a pin to continue"
            : name.trim().length < 2
              ? "Add a name to continue"
              : "Continue & confirm location"}
        </button>
      </div>
    </div>
  );
}
