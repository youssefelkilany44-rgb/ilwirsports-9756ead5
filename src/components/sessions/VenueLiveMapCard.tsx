/**
 * VenueLiveMapCard
 * ────────────────
 * Premium immersive map preview shown inside the Venue step.
 *
 * Design pillars:
 *  - Dark cinematic CartoDB "Dark Matter" tiles
 *  - Emerald pulse + gold ambient glow around the active venue marker
 *  - Glassmorphism overlay with venue name, straight-line distance, activity
 *  - Soft particle / breathing atmosphere behind the card
 *  - Smooth easing when the venue changes (animated flyTo)
 *
 * Honest data only:
 *  - Distance is haversine (straight-line) and stays labelled "straight-line".
 *    A drive time appears only when `getMapDirections` returns a real road; a
 *    failed or unconfigured provider falls back to the straight line with no ETA,
 *    never to a guessed one.
 *  - Metric truth table:
 *    • sessionsThisMonth / upcomingSessions / peakHourLabel / topSportName:
 *      getVenueLiveStatsFn, sessions within ~110m, current calendar month.
 *    • activePlayersNearby: distinct rostered users on upcoming sessions at
 *      this coordinate window; user-facing copy says rostered, not nearby/live.
 *    • mosque / parking: getVenueAmenitiesFn, Overpass result only; hidden
 *      when null. No fabricated joined, attended, ETA, or live-nearby claims.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  EMPTY_VENUE_DRAFT,
  getVenueDirectionsLink,
  toVenueCoordinates,
  VENUE_DIRECTIONS_UNAVAILABLE_COPY,
} from "@/lib/venue-model";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Activity,
  Car,
  Crosshair,
  Expand,
  Flame,
  MapPin,
  Minimize2,
  Moon,
  Navigation,
  Sunrise,
  Users,
  X,
} from "lucide-react";

function haptic(ms = 10) {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(ms);
    }
  } catch {
    // Browser vibration is optional and may be unavailable or blocked.
  }
}
import type * as LeafletNS from "leaflet";
import { haversine } from "@/lib/geo";
import { formatDistance } from "@/lib/distance";
import { getVenueLiveStatsFn } from "@/lib/venue-stats.functions";
import { getVenueAmenitiesFn } from "@/lib/venue-amenities.functions";
import { attachResizeListeners, createInvalidator } from "@/lib/leaflet-resize";
import { createBaseLayer, type MapTileProvider } from "@/lib/map/tile-provider";
import { routePolyline } from "@/lib/map/route-layer";
import { getMapDirections } from "@/lib/map-directions.functions";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

type Props = {
  venueName: string | null;
  venueCity?: string | null;
  venueAddress?: string | null;
  lat: number | null;
  lng: number | null;
  sportId: string | null;
  sportLabel?: string | null;
  /** Emoji glyph for the selected sport — rendered inside the venue marker. */
  sportEmoji?: string | null;
  userLat?: number | null;
  userLng?: number | null;
  /** When true, fetch + show mosque + prayer-friendly chips. */
  barakahMode?: boolean;
  /** Open the existing venue picker directly at its drop-pin map. */
  onOpenDropPin?: () => void;
  /**
   * 030 FR-030-005: when supplied, the venue marker is draggable and reports
   * the dropped coordinates. The creator owns the value; this component never
   * keeps a second source of truth for lat/lng.
   */
  onPinMove?: (lat: number, lng: number) => void;
  onMapStatusChange?: (status: "idle" | "loading" | "ready" | "error") => void;
};

export function VenueLiveMapCard({
  venueName,
  venueCity,
  venueAddress,
  lat,
  lng,
  sportId,
  sportLabel,
  sportEmoji,
  userLat,
  userLng,
  barakahMode = false,
  onOpenDropPin,
  onPinMove,
  onMapStatusChange,
}: Props) {
  // Keep the latest callback without re-creating the Leaflet marker on every
  // parent render; the marker effect already re-runs when lat/lng change.
  const onPinMoveRef = useRef(onPinMove);
  onPinMoveRef.current = onPinMove;
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const venueLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const userLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const mosqueLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const LRef = useRef<typeof LeafletNS | null>(null);
  // Coordinates are controlled separately from the lifetime of the basemap.
  // A pin move must not cancel its tile callbacks or reset painted tiles.
  const coordinatesRef = useRef({ lat, lng });
  coordinatesRef.current = { lat, lng };

  const hasVenue = lat != null && lng != null;
  const [expanded, setExpanded] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tileProvider, setTileProvider] = useState<MapTileProvider>("osm");
  const [mapStatus, setMapStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [mapRetryKey, setMapRetryKey] = useState(0);

  useEffect(() => {
    onMapStatusChange?.(mapStatus);
  }, [mapStatus, onMapStatusChange]);

  const recenter = useCallback(() => {
    const map = mapRef.current;
    if (!map || !hasVenue) return;
    haptic(8);
    if (userLat != null && userLng != null && LRef.current) {
      const bounds = LRef.current.latLngBounds([
        [userLat, userLng],
        [lat!, lng!],
      ]);
      map.flyToBounds(bounds, { padding: [60, 60], maxZoom: 15, duration: 0.9 });
    } else {
      map.flyTo([lat!, lng!], 15, { animate: true, duration: 0.9 });
    }
  }, [hasVenue, lat, lng, userLat, userLng]);

  // ── Straight-line distance only ──────────────────────────────────
  const distanceKm = useMemo(() => {
    if (!hasVenue || userLat == null || userLng == null) return null;
    return haversine(userLat, userLng, lat!, lng!);
  }, [hasVenue, lat, lng, userLat, userLng]);

  // ── Real road route (T026) ───────────────────────────────────────
  // Only fetched when both ends are known. A failure is not an error state for
  // the card: the straight-line distance and the dashed line stay, and no ETA is
  // shown, because a guessed drive time would be a fabrication.
  const reduceMotion = useReducedMotion() ?? false;
  const fetchDirections = useServerFn(getMapDirections);
  const routeQuery = useQuery({
    queryKey: ["venue-route", userLat, userLng, lat, lng],
    enabled: hasVenue && userLat != null && userLng != null,
    queryFn: () =>
      fetchDirections({
        data: {
          from: { lat: userLat!, lng: userLng! },
          to: { lat: lat!, lng: lng! },
          profile: "driving" as const,
        },
      }),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const routeChoice = useMemo(() => {
    const from: [number, number] = [userLat ?? 0, userLng ?? 0];
    const to: [number, number] = [lat ?? 0, lng ?? 0];
    return routePolyline(routeQuery.data ?? null, { from, to }, reduceMotion);
  }, [routeQuery.data, userLat, userLng, lat, lng, reduceMotion]);

  // ── Live stats (real, server-side count) ─────────────────────────
  const fetchStats = useServerFn(getVenueLiveStatsFn);
  const stats = useQuery({
    queryKey: ["venue-live-stats", lat, lng, sportId],
    enabled: hasVenue,
    queryFn: () => fetchStats({ data: { lat: lat!, lng: lng!, sportId: sportId ?? null } }),
    staleTime: 60_000,
  });

  // ── Amenities (real OSM, only fetched in Barakah mode) ───────────
  const fetchAmenities = useServerFn(getVenueAmenitiesFn);
  const amenities = useQuery({
    queryKey: ["venue-amenities", lat, lng, barakahMode],
    enabled: hasVenue && barakahMode,
    queryFn: () => fetchAmenities({ data: { lat: lat!, lng: lng! } }),
    staleTime: 24 * 60 * 60_000,
  });

  // ── Map lifecycle ────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hasVenue || !wrapRef.current) {
      if (!hasVenue) {
        mapRef.current?.remove();
        mapRef.current = null;
        LRef.current = null;
        venueLayerRef.current = null;
        userLayerRef.current = null;
        mosqueLayerRef.current = null;
        setMapStatus("idle");
      }
      return;
    }
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    let tileTimeout: ReturnType<typeof setTimeout> | null = null;
    setMapStatus("loading");

    (async () => {
      try {
        const [{ default: L }] = await Promise.all([
          import("leaflet"),
          import("leaflet/dist/leaflet.css"),
        ]);
        if (cancelled || !wrapRef.current) return;
        LRef.current = L;

        const coordinates = coordinatesRef.current;
        if (coordinates.lat == null || coordinates.lng == null) return;
        if (!mapRef.current) {
          mapRef.current = L.map(wrapRef.current, {
            zoomControl: false,
            attributionControl: false,
            dragging: true,
            scrollWheelZoom: true,
            doubleClickZoom: true,
            boxZoom: false,
            touchZoom: true,
            keyboard: true,
            inertia: true,
            inertiaDeceleration: 2200,
            worldCopyJump: true,
            zoomSnap: 0.25,
            wheelPxPerZoomLevel: 80,
          }).setView([coordinates.lat, coordinates.lng], 15);

          // Two-finger pan on mobile keeps single-finger gestures available
          // for vertical page scroll, but we still allow drag for desktop.
          L.control.zoom({ position: "bottomright" }).addTo(mapRef.current);

          createBaseLayer(L, {
            onProviderChange: setTileProvider,
            onStatusChange: (status) => {
              if (cancelled) return;
              if (status === "ready") {
                if (tileTimeout) clearTimeout(tileTimeout);
                tileTimeout = null;
                setMapStatus("ready");
              } else if (status === "failed") {
                setMapStatus("error");
              } else {
                setMapStatus("loading");
              }
            },
          }).addTo(mapRef.current);
        }

        const invalidate = createInvalidator(() => mapRef.current);
        const detach = attachResizeListeners(wrapRef.current, invalidate);
        tileTimeout = setTimeout(() => {
          // Leaflet map.whenReady() is NOT evidence of a painted tile.
          // A slow/blocked basemap must expose an actionable fallback.
          if (!cancelled) setMapStatus((state) => (state === "loading" ? "error" : state));
        }, 10_000);
        cleanup = () => {
          detach();
          if (tileTimeout) clearTimeout(tileTimeout);
        };
      } catch {
        if (!cancelled) {
          mapRef.current?.remove();
          mapRef.current = null;
          LRef.current = null;
          setMapStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      cleanup?.();
      if (tileTimeout) clearTimeout(tileTimeout);
      mapRef.current?.remove();
      mapRef.current = null;
      LRef.current = null;
      venueLayerRef.current = null;
      userLayerRef.current = null;
      mosqueLayerRef.current = null;
    };
  }, [hasVenue, mapRetryKey]);

  // Smooth fly when venue changes
  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L || !hasVenue || mapStatus !== "ready") return;

    map.flyTo([lat!, lng!], 15, { animate: true, duration: 1.0, easeLinearity: 0.25 });

    if (venueLayerRef.current) venueLayerRef.current.remove();
    venueLayerRef.current = L.layerGroup().addTo(map);

    // Concentric ambient rings (gold halo + emerald pulse)
    L.circle([lat!, lng!], {
      radius: 280,
      color: "transparent",
      fillColor: "#f5d27a",
      fillOpacity: 0.06,
    }).addTo(venueLayerRef.current);
    L.circle([lat!, lng!], {
      radius: 140,
      color: "#34d399",
      weight: 1,
      opacity: 0.35,
      fillColor: "#34d399",
      fillOpacity: 0.1,
      className: "ilwir-venue-ring-pulse",
    }).addTo(venueLayerRef.current);

    // Marker dot — embeds the sport emoji so the pin reflects the sport.
    const safeEmoji = (sportEmoji ?? "").replace(/[<>&"']/g, "");
    const icon = L.divIcon({
      html: `
        <div class="ilwir-marker">
          <span class="ilwir-marker__core">${safeEmoji ? `<span class="ilwir-marker__glyph">${safeEmoji}</span>` : ""}</span>
          <span class="ilwir-marker__ring"></span>
          <span class="ilwir-marker__ring ilwir-marker__ring--lg"></span>
        </div>`,
      className: "",
      iconSize: [48, 48],
      iconAnchor: [24, 24],
    });
    const draggable = typeof onPinMoveRef.current === "function";
    const marker = L.marker([lat!, lng!], {
      icon,
      interactive: true,
      keyboard: true,
      riseOnHover: true,
      zIndexOffset: 1000,
      // 030 FR-030-005: the creator can fine-tune the pin directly on the map.
      draggable,
      autoPan: true,
      autoPanPadding: [60, 60],
    })
      .addTo(venueLayerRef.current)
      .on("click", () => {
        haptic(12);
        setSheetOpen(true);
      })
      .on("dragend", () => {
        const next = marker.getLatLng();
        if (!Number.isFinite(next.lat) || !Number.isFinite(next.lng)) return;
        haptic(12);
        onPinMoveRef.current?.(next.lat, next.lng);
      });
    if (marker.getElement()) {
      marker.getElement()!.setAttribute("aria-label", `Open details for ${venueName ?? "venue"}`);
      marker.getElement()!.setAttribute("role", "button");
      if (draggable) {
        marker.getElement()!.setAttribute("data-draggable-pin", "true");
        marker.getElement()!.setAttribute("tabindex", "0");
      }
    }
  }, [hasVenue, lat, lng, sportEmoji, venueName, mapStatus, onPinMove]);

  // User position marker + ambient route line
  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L || !hasVenue || mapStatus !== "ready") return;
    if (userLayerRef.current) userLayerRef.current.remove();
    if (userLat == null || userLng == null) return;

    userLayerRef.current = L.layerGroup().addTo(map);

    const userIcon = L.divIcon({
      html: `<div class="ilwir-user-dot"><span></span></div>`,
      className: "",
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    L.marker([userLat, userLng], { icon: userIcon, interactive: false }).addTo(
      userLayerRef.current,
    );

    // A real route replaces the straight line completely; without one the dashed
    // straight line stays and the overlay keeps saying "straight-line".
    L.polyline(routeChoice.coords, {
      color: routeChoice.style.color,
      weight: routeChoice.style.weight,
      opacity: routeChoice.style.opacity,
      ...(routeChoice.style.dashArray ? { dashArray: routeChoice.style.dashArray } : {}),
      className: routeChoice.style.className,
    }).addTo(userLayerRef.current);

    // Fit both points with padding so the user can read the route — pad
    // generously so neither marker gets hidden under the top pills or the
    // bottom glassmorphism info card overlaying the map.
    const bounds = L.latLngBounds([
      [userLat, userLng],
      [lat!, lng!],
    ]);
    map.flyToBounds(bounds, {
      paddingTopLeft: [70, 70],
      paddingBottomRight: [70, 160],
      maxZoom: 15,
      duration: 1.0,
      easeLinearity: 0.25,
    });
  }, [hasVenue, lat, lng, userLat, userLng, routeChoice, mapStatus]);

  // Mosque marker — only when Barakah is on AND OSM actually returned one.
  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L || mapStatus !== "ready") return;
    if (mosqueLayerRef.current) {
      mosqueLayerRef.current.remove();
      mosqueLayerRef.current = null;
    }
    if (!barakahMode) return;
    const mLat = amenities.data?.nearestMosqueLat;
    const mLng = amenities.data?.nearestMosqueLng;
    if (mLat == null || mLng == null) return;

    mosqueLayerRef.current = L.layerGroup().addTo(map);
    const mosqueIcon = L.divIcon({
      html: `<div class="ilwir-mosque-pin"><span>☾</span></div>`,
      className: "",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    L.marker([mLat, mLng], { icon: mosqueIcon, interactive: false }).addTo(mosqueLayerRef.current);
  }, [barakahMode, amenities.data?.nearestMosqueLat, amenities.data?.nearestMosqueLng, mapStatus]);

  // Interpretive context copy removed: `popularity` is a threshold on
  // sessionsThisMonth, not a mood/quality signal. Show the raw count instead.
  const contextLine: string | null = null;

  // ── Empty state ──────────────────────────────────────────────────
  if (!hasVenue) {
    return (
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-emerald-core/[0.04] via-card to-card p-6">
        <div className="pointer-events-none absolute inset-0 opacity-60">
          <div className="absolute -top-10 -left-10 h-48 w-48 rounded-full bg-emerald-core/15 blur-3xl" />
          <div className="absolute -bottom-12 -right-12 h-56 w-56 rounded-full bg-amber-300/10 blur-3xl" />
        </div>
        <div className="relative flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div className="grid h-12 w-12 place-items-center rounded-2xl border border-emerald-core/30 bg-emerald-core/10 text-emerald-glow">
            <MapPin className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-pearl">Pick a venue to light up the map</p>
            <p className="text-[11px] text-mist">
              No venue selected. Open the map to place a pin or search for a real venue.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDropPin}
            data-testid="session-venue-open-map"
            disabled={!onOpenDropPin}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-core/40 bg-emerald-core/15 px-4 text-sm font-semibold text-emerald-glow transition hover:bg-emerald-core/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Open map and drop a pin
          </button>
        </div>
      </div>
    );
  }

  return (
    <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
      <div className="relative">
        {/* ambient particle / breathing field behind the card */}
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute inset-x-6 -top-2 h-32 rounded-full bg-emerald-core/15 blur-3xl animate-ilwir-breathe" />
          <div className="absolute -bottom-4 right-10 h-32 w-32 rounded-full bg-amber-300/15 blur-3xl" />
        </div>

        <motion.div
          layout
          initial={{ opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-3xl border border-emerald-core/30 bg-card shadow-[0_30px_60px_-30px_oklch(0.78_0.16_156/0.45)]"
        >
          {mapStatus === "loading" && (
            <div
              role="status"
              className="absolute inset-0 z-[20] grid place-items-center bg-card/75 text-sm text-pearl"
            >
              Loading venue map…
            </div>
          )}
          {/* 030 FR-030-005: a stationary skeleton pin holds the venue position
            while Leaflet boots, so the real marker never appears to jump. */}
          {hasVenue && mapStatus !== "ready" && (
            <div
              data-testid="venue-pin-skeleton"
              aria-hidden
              className="pointer-events-none absolute left-1/2 top-1/2 z-[21] -translate-x-1/2 -translate-y-1/2"
            >
              <div className="h-6 w-6 animate-pulse rounded-full border-2 border-emerald-core/70 bg-emerald-core/20 shadow-[0_0_24px_rgba(52,211,153,0.35)]" />
              <div className="mx-auto -mt-1 h-2 w-1 rounded-b bg-emerald-core/50" />
            </div>
          )}
          {mapStatus === "error" && (
            <div
              role="alert"
              data-testid="venue-map-fallback"
              className="absolute inset-0 z-[850] grid place-items-center bg-card/95 px-4 py-5 text-center"
            >
              <div className="w-full max-w-xs rounded-2xl border border-emerald-core/30 bg-background/90 p-4 shadow-xl">
                <p className="text-sm font-bold text-pearl">Map temporarily unavailable</p>
                <p className="mt-1 text-xs leading-relaxed text-mist">
                  {venueName ?? "Selected venue"}
                  {venueAddress ? ` · ${venueAddress}` : ""}
                </p>
                <p className="mt-2 text-xs text-mist">
                  Your venue is saved. You can still open directions.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMapRetryKey((key) => key + 1);
                    }}
                    className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-xs font-bold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                  >
                    Retry map
                  </button>
                  {(() => {
                    const link = getVenueDirectionsLink({
                      ...EMPTY_VENUE_DRAFT,
                      name: venueName,
                      formattedAddress: venueAddress ?? null,
                      coordinates: toVenueCoordinates(lat, lng),
                    });
                    return link.available ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1 rounded-full bg-emerald-core px-4 text-xs font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        <Navigation className="h-4 w-4" aria-hidden />
                        Google Maps
                      </a>
                    ) : null;
                  })()}
                </div>
              </div>
            </div>
          )}
          {/* the map */}
          <motion.div
            ref={wrapRef}
            aria-label={`Map showing ${venueName ?? "selected venue"}`}
            role="img"
            animate={{ height: expanded ? 460 : 280 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className={"relative w-full ilwir-dark-map ilwir-map-provider-" + tileProvider}
            style={{ perspective: "1200px" }}
          />

          {/* gradient & vignette overlays for cinematic depth */}
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-card/95" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,oklch(0.18_0.02_240/0.55)_100%)]" />
            <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-card/70 to-transparent" />
            {/* drifting light reflection */}
            <div className="absolute inset-0 ilwir-scan opacity-40 mix-blend-screen" />
          </div>

          {/* OSM legal attribution — visible linked badge; clicks never reach the map. */}
          <div className="pointer-events-none absolute left-3 top-3 z-[400] select-none rounded bg-onyx/80 px-2 py-0.5 text-[9px] backdrop-blur-sm">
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
            {tileProvider === "carto-dark" && (
              <>
                <span> · © CARTO</span>
                {/* Honest fallback label: the premium Mapbox style is not active. */}
                <span
                  data-testid="basic-map-label"
                  className="ml-1 rounded bg-white/10 px-1 font-semibold text-pearl/90"
                >
                  Basic map
                </span>
              </>
            )}
          </div>

          {/* right-side floating controls */}
          <div className="absolute right-3 top-14 z-[400] flex flex-col gap-2">
            <button
              type="button"
              onClick={recenter}
              aria-label="Recenter map"
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/55 text-pearl backdrop-blur-xl transition active:scale-90 hover:border-emerald-core/50 hover:text-emerald-glow"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            {(() => {
              const link = getVenueDirectionsLink({
                ...EMPTY_VENUE_DRAFT,
                name: venueName,
                formattedAddress: venueAddress ?? null,
                coordinates: toVenueCoordinates(lat, lng),
              });
              return link.available ? (
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => haptic(8)}
                  aria-label={`Open directions to ${venueName ?? "venue"} in Google Maps (opens in new tab)`}
                  title="Open directions in Google Maps"
                  className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/55 text-pearl backdrop-blur-xl transition active:scale-90 hover:border-amber-300/50 hover:text-amber-200"
                >
                  <Navigation className="h-4 w-4" />
                </a>
              ) : (
                <span
                  aria-disabled="true"
                  title={VENUE_DIRECTIONS_UNAVAILABLE_COPY}
                  className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-white/5 text-mist"
                >
                  <Navigation className="h-4 w-4" />
                </span>
              );
            })()}
            <button
              type="button"
              onClick={() => {
                haptic(8);
                setExpanded((v) => !v);
                setTimeout(() => mapRef.current?.invalidateSize(), 480);
              }}
              aria-label={expanded ? "Shrink map" : "Expand map"}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/55 text-pearl backdrop-blur-xl transition active:scale-90 hover:border-emerald-core/50 hover:text-emerald-glow"
            >
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Expand className="h-4 w-4" />}
            </button>
          </div>

          {/* top-right pill: straight-line distance */}
          <AnimatePresence>
            {(distanceKm != null || routeChoice.isRealRoute) && (
              <motion.div
                key="eta"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="absolute right-3 top-3 flex items-center gap-2 rounded-full border border-white/15 bg-black/40 px-3 py-1.5 backdrop-blur-xl"
              >
                <Navigation className="h-3.5 w-3.5 text-emerald-glow" aria-hidden="true" />
                {routeChoice.isRealRoute ? (
                  <>
                    <span className="text-[11px] font-semibold text-pearl">{routeChoice.eta}</span>
                    <span className="text-[11px] text-mist">·</span>
                    <span className="text-[11px] font-semibold text-pearl">
                      {routeChoice.distance}
                    </span>
                    <span className="ml-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                      drive
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] font-semibold text-pearl">
                      {formatDistance(distanceKm) ?? "—"}
                    </span>
                    <span className="ml-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                      straight-line
                    </span>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Popularity pill removed: `popularity` is a raw-count threshold
            (12/4/1 sessions this month). The count itself is shown below. */}

          {/* bottom glassmorphism info card */}
          <div className="absolute inset-x-3 bottom-3">
            <SheetTrigger asChild>
              <motion.button
                type="button"
                layout
                onClick={() => {
                  haptic(10);
                  recenter();
                }}
                aria-label={`Focus ${venueName ?? "venue"} on map and open details`}
                whileTap={{ scale: 0.985 }}
                className="group block w-full text-left rounded-2xl border border-white/10 bg-black/55 p-4 backdrop-blur-md shadow-[0_10px_30px_-10px_oklch(0_0_0/0.6)] transition hover:border-emerald-core/50 hover:shadow-[0_14px_40px_-12px_oklch(0.78_0.16_156/0.45)]"
              >
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-core/40 bg-gradient-to-br from-emerald-core/30 to-emerald-core/5 text-emerald-glow shadow-emerald-soft">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-pearl">
                      {venueName || "Selected venue"}
                    </p>
                    <p className="truncate text-[11px] text-mist">
                      {venueCity || venueAddress || "Live preview"}
                    </p>
                  </div>
                </div>

                {/* honest stat chips — only render when we have real values */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {stats.isLoading ? (
                    <div className="h-6 w-40 animate-pulse rounded-full bg-white/5" />
                  ) : (
                    <>
                      {/* Privacy threshold: only show rostered count when ≥3
                      to avoid revealing an individual's presence at a venue. */}
                      {stats.data && stats.data.activePlayersNearby >= 3 && (
                        <Chip
                          icon={<Users className="h-3 w-3" />}
                          label={`${stats.data.activePlayersNearby} rostered on upcoming sessions`}
                        />
                      )}
                      {/* Popularity chip removed — same signal as sessionsThisMonth,
                      shown as raw count below. */}
                      {stats.data && stats.data.sessionsThisMonth > 0 && (
                        <Chip
                          icon={<Activity className="h-3 w-3" />}
                          label={`${stats.data.sessionsThisMonth} session${stats.data.sessionsThisMonth === 1 ? "" : "s"} this month`}
                        />
                      )}
                      {stats.data && stats.data.upcomingSessions > 0 && (
                        <Chip
                          icon={<Users className="h-3 w-3" />}
                          label={`${stats.data.upcomingSessions} upcoming this month`}
                        />
                      )}
                      {stats.data?.peakHourLabel && (
                        <Chip
                          icon={<Sunrise className="h-3 w-3" />}
                          label={`Peak: ${stats.data.peakHourLabel}`}
                        />
                      )}
                      {barakahMode && stats.data?.prayerFriendly === true && (
                        <Chip
                          icon={<Moon className="h-3 w-3" />}
                          label="Prayer-break friendly"
                          tone="amber"
                        />
                      )}
                      {barakahMode && amenities.data?.nearestMosqueMeters != null && (
                        <Chip
                          icon={<Moon className="h-3 w-3" />}
                          label={`Mosque ${formatDistance(amenities.data.nearestMosqueMeters / 1000) ?? `${amenities.data.nearestMosqueMeters}m`} away`}
                          tone="amber"
                        />
                      )}
                      {amenities.data?.parkingNearby === true && (
                        <Chip
                          icon={<Car className="h-3 w-3" />}
                          label={
                            amenities.data.parkingMeters != null
                              ? `Parking nearby · ${amenities.data.parkingMeters}m`
                              : "Parking nearby"
                          }
                        />
                      )}
                      {stats.data?.topSportName && !sportId && (
                        <Chip
                          icon={<DiamondIcon className="h-3 w-3" />}
                          label={`Top: ${stats.data.topSportName}`}
                        />
                      )}
                    </>
                  )}
                </div>

                {contextLine && (
                  <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-mist">
                    <DiamondIcon
                      className="mt-0.5 h-3 w-3 shrink-0 text-emerald-glow"
                      aria-hidden="true"
                    />
                    <span className="italic">{contextLine}</span>
                  </p>
                )}
              </motion.button>
            </SheetTrigger>
          </div>
        </motion.div>

        {/* tappable venue intelligence sheet */}
        <SheetContent
          side="bottom"
          hideDefaultClose
          overlayClassName="z-[119]"
          className="inset-x-3 z-[120] mx-auto max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-1rem)] w-auto max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border border-emerald-core/30 bg-card p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] shadow-[0_-30px_80px_-20px_oklch(0.78_0.16_156/0.5)] sm:inset-y-0 sm:my-auto sm:rounded-3xl"
        >
          <SheetTitle className="sr-only">{`${venueName ?? "Venue"} details`}</SheetTitle>
          <SheetDescription className="sr-only">
            Venue information, activity counts, and map actions.
          </SheetDescription>
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15 sm:hidden" />
          <SheetClose asChild>
            <button
              type="button"
              aria-label="Close venue details"
              className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-black/40 text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </SheetClose>

          <div className="flex items-start gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-emerald-core/40 bg-gradient-to-br from-emerald-core/30 to-emerald-core/5 text-emerald-glow shadow-emerald-soft">
              <span className="text-lg">{sportEmoji || "📍"}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-pearl">
                {venueName || "Selected venue"}
              </p>
              <p className="truncate text-xs text-mist">
                {venueCity || venueAddress || "Live venue"}
              </p>
              {distanceKm != null && (
                <p className="mt-1 text-[11px] text-mist">
                  {formatDistance(distanceKm)} away · straight-line from your location
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {/* Rostered count gated at ≥3 for privacy. */}
            <SheetStat
              label="Rostered on upcoming"
              value={
                stats.data && stats.data.activePlayersNearby >= 3
                  ? stats.data.activePlayersNearby
                  : null
              }
            />
            <SheetStat label="Sessions this month" value={stats.data?.sessionsThisMonth} />
            <SheetStat label="Upcoming this month" value={stats.data?.upcomingSessions} />
            <SheetStat label="Peak time" value={stats.data?.peakHourLabel} />
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {/* Popularity chip removed — same signal as sessionsThisMonth above. */}
            {barakahMode && stats.data?.prayerFriendly && (
              <Chip
                icon={<Moon className="h-3 w-3" />}
                label="Prayer-break friendly"
                tone="amber"
              />
            )}
            {barakahMode && amenities.data?.nearestMosqueMeters != null && (
              <Chip
                icon={<Moon className="h-3 w-3" />}
                label={`Mosque ${amenities.data.nearestMosqueMeters}m`}
                tone="amber"
              />
            )}
            {amenities.data?.parkingNearby && (
              <Chip icon={<Car className="h-3 w-3" />} label="Parking nearby" />
            )}
          </div>

          {contextLine && (
            <p className="mt-4 flex items-start gap-1.5 rounded-xl border border-emerald-core/20 bg-emerald-core/5 p-3 text-[12px] leading-relaxed text-pearl">
              <DiamondIcon
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow"
                aria-hidden="true"
              />
              <span className="italic">{contextLine}</span>
            </p>
          )}

          <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-4 border-t border-border bg-card/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex justify-end">
            <SheetClose asChild>
              <button
                type="button"
                className="min-h-11 w-full rounded-full border border-border px-3 py-2 text-xs font-semibold text-mist transition hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                Close
              </button>
            </SheetClose>
          </div>
        </SheetContent>

        {/* scoped marker / route styles */}
        <style>{`
        .ilwir-marker { position: relative; width: 48px; height: 48px; display:grid; place-items:center; }
        .ilwir-marker__core {
          position: relative; width: 28px; height: 28px; border-radius: 9999px;
          background: radial-gradient(circle at 30% 30%, oklch(0.22 0.01 240), oklch(0.10 0.01 240));
          box-shadow:
            0 0 0 1.5px oklch(0.82 0.14 88 / 0.95),
            0 0 0 3px oklch(0.18 0.02 240 / 0.85),
            0 0 22px 6px oklch(0.78 0.16 156 / 0.55),
            0 6px 14px -2px rgba(0,0,0,0.6),
            0 0 2px 1px rgba(255,255,255,0.08) inset;
          display: grid; place-items: center;
          z-index: 3;
        }
        .ilwir-marker__glyph {
          font-size: 14px; line-height: 1; filter: drop-shadow(0 1px 1px rgba(0,0,0,0.6));
        }
        .ilwir-mosque-pin {
          width: 28px; height: 28px; border-radius: 9999px;
          background: radial-gradient(circle at 30% 30%, oklch(0.95 0.08 90), oklch(0.72 0.16 80));
          border: 2px solid oklch(0.18 0.02 240 / 0.9);
          box-shadow: 0 0 14px 3px oklch(0.78 0.14 80 / 0.55);
          display: grid; place-items: center; color: #1a1208; font-weight: 700;
        }
        .ilwir-mosque-pin span { font-size: 14px; line-height: 1; }
        .ilwir-marker__ring {
          position: absolute; width: 28px; height: 28px; border-radius: 9999px;
          border: 1.5px solid oklch(0.85 0.16 156 / 0.7);
          animation: ilwir-pulse 2.4s cubic-bezier(0.22, 1, 0.36, 1) infinite;
        }
        .ilwir-marker__ring--lg {
          width: 44px; height: 44px;
          border-color: oklch(0.85 0.16 156 / 0.35);
          animation-delay: 0.6s;
        }
        @keyframes ilwir-pulse {
          0% { transform: scale(0.6); opacity: 0.9; }
          80% { opacity: 0; }
          100% { transform: scale(1.6); opacity: 0; }
        }
        .ilwir-user-dot {
          width: 16px; height: 16px; border-radius: 9999px;
          background: oklch(0.95 0.04 240 / 0.95);
          border: 2px solid oklch(0.65 0.18 240);
          box-shadow: 0 0 12px 2px oklch(0.65 0.18 240 / 0.55);
          display:grid; place-items:center;
        }
        .ilwir-user-dot span {
          width: 4px; height: 4px; border-radius: 9999px; background: #0b0f14;
        }
        .leaflet-interactive.ilwir-route-glow {
          filter: drop-shadow(0 0 4px oklch(0.78 0.16 156 / 0.55));
        }
        .leaflet-interactive.ilwir-venue-ring-pulse {
          animation: ilwir-ring-breathe 4s ease-in-out infinite;
          transform-origin: center;
        }
        @keyframes ilwir-ring-breathe {
          0%, 100% { opacity: 0.35; }
          50% { opacity: 0.7; }
        }
        @keyframes ilwir-breathe {
          0%, 100% { opacity: 0.55; transform: scale(1); }
          50% { opacity: 0.85; transform: scale(1.04); }
        }
        .animate-ilwir-breathe { animation: ilwir-breathe 5s ease-in-out infinite; }
        .ilwir-scan {
          background: linear-gradient(115deg, transparent 30%, oklch(0.78 0.16 156 / 0.06) 45%, oklch(0.85 0.12 90 / 0.05) 55%, transparent 70%);
          background-size: 220% 220%;
          animation: ilwir-scan-move 9s ease-in-out infinite;
        }
        @keyframes ilwir-scan-move {
          0% { background-position: 0% 0%; }
          50% { background-position: 100% 100%; }
          100% { background-position: 0% 0%; }
        }
        .leaflet-container { background: oklch(0.14 0.015 240) !important; }
        .leaflet-marker-icon { transition: transform 180ms ease; }
        .leaflet-marker-icon:hover { transform: translate(-50%, -50%) scale(1.08); }
      `}</style>
      </div>
    </Sheet>
  );
}

function SheetStat({ label, value }: { label: string; value: number | string | null | undefined }) {
  const display = value == null || value === 0 || value === "" ? "—" : String(value);
  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-3">
      <p className="text-[10px] uppercase tracking-wider text-mist">{label}</p>
      <p className="mt-1 text-lg font-semibold text-pearl">{display}</p>
    </div>
  );
}

function Chip({
  icon,
  label,
  tone = "emerald",
}: {
  icon: React.ReactNode;
  label: string;
  tone?: "emerald" | "amber";
}) {
  const cls =
    tone === "amber"
      ? "border-amber-300/40 bg-amber-300/10 text-amber-100"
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
