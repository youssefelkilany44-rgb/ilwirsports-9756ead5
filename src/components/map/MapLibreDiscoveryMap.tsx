import { useEffect, useRef, useState } from "react";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { buildSessionPinHtml } from "@/lib/map/pins";
import { buildMapFitCoordinates, mapFitPadding, type SessionMapScope } from "@/lib/map/map-viewport-fit";
import { useThemePrefsStore } from "@/lib/theme-prefs";
import { useMotionPreference } from "@/hooks/use-motion-preference";

/**
 * R151 — GPU-accelerated MapLibre GL JS 3D Vector Discovery Map.
 *
 * Uses OpenFreeMap Apache-2.0 vector tiles (zero API key required):
 *   - Day mode:   https://tiles.openfreemap.org/styles/liberty
 *   - Night mode: https://tiles.openfreemap.org/styles/dark
 *
 * Supports real 3D tilted camera perspective (pitch 52deg), smooth flyTo on
 * marker selection, live Day/Night style switching, and automatic graceful
 * fallback to DarkLeafletMap if WebGL is unavailable.
 */
export const MAPLIBRE_STYLE_DAY = "https://tiles.openfreemap.org/styles/liberty";
export const MAPLIBRE_STYLE_NIGHT = "https://tiles.openfreemap.org/styles/dark";
export const MAPLIBRE_DEFAULT_PITCH_3D = 52;
export const MAPLIBRE_DEFAULT_BEARING_3D = -12;

export function resolveMapLibreStyle(mode: "day" | "night" | "dark" | "light"): string {
  return mode === "day" || mode === "light" ? MAPLIBRE_STYLE_DAY : MAPLIBRE_STYLE_NIGHT;
}

export function hasWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

export type MapLibreSessionMarker = {
  id: string;
  lat: number;
  lng: number;
  title: string;
  sportSlug?: string | null;
  tone?: "open" | "filling" | "last" | "unknown";
  isJoinedOrHosted?: boolean;
  isHosted?: boolean;
};

export interface MapLibreDiscoveryMapProps {
  center: { lat: number; lng: number };
  markers: MapLibreSessionMarker[];
  selectedId: string | null;
  fitScope: SessionMapScope;
  is3d: boolean;
  onSelect: (id: string) => void;
  onFallbackToLeaflet: () => void;
}

export function MapLibreDiscoveryMap({
  center,
  markers,
  selectedId,
  fitScope,
  is3d,
  onSelect,
  onFallbackToLeaflet,
}: MapLibreDiscoveryMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const markersRef = useRef<any[]>([]);
  const styleRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onFallbackRef = useRef(onFallbackToLeaflet);
  onFallbackRef.current = onFallbackToLeaflet;

  const themeMode = useThemePrefsStore((s) => s.mode);
  const { reduced } = useMotionPreference();
  const targetStyle = resolveMapLibreStyle(themeMode);

  // 1. Initialize MapLibre GL map once on client
  useEffect(() => {
    if (!hasWebGLSupport()) {
      onFallbackRef.current();
      return;
    }

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let loadWatchdog: ReturnType<typeof setTimeout> | null = null;

    (async () => {
      try {
        const mod = await import("maplibre-gl");
        await import("maplibre-gl/dist/maplibre-gl.css");
        if (cancelled || !containerRef.current) return;

        const maplibregl = (mod as any).default ?? mod;
        // R156: Use Vite-bundled ?url worker asset so strict CSP never hits a 404 on /assets/maplibre-gl/...
        if (typeof maplibregl.setWorkerUrl === "function" && typeof maplibreWorkerUrl === "string") {
          maplibregl.setWorkerUrl(maplibreWorkerUrl);
        }

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: targetStyle,
          center: [center.lng, center.lat],
          zoom: 13.2,
          pitch: is3d ? MAPLIBRE_DEFAULT_PITCH_3D : 0,
          bearing: is3d ? MAPLIBRE_DEFAULT_BEARING_3D : 0,
          antialias: true,
          attributionControl: false,
        });

        styleRef.current = targetStyle;
        mapRef.current = map;
        setMapReady(true);

        let styleLoaded = false;
        map.on("load", () => {
          styleLoaded = true;
          if (loadWatchdog) {
            clearTimeout(loadWatchdog);
            loadWatchdog = null;
          }
          // The route wraps the map in an opacity-0 -> 1 intro transition
          // (T094 mapOpen preset). With a warm CDN the first painted frame
          // lands while the container is still transparent, the compositor
          // drops it, and MapLibre (render-on-demand) never paints again —
          // the canvas stays black until a camera move or resize. Force
          // repaints after the intro window so the settled frame always
          // reaches the screen. triggerRepaint only requests a frame, so
          // these are no-ops when the intro never dropped anything.
          const repaint = () => {
            try {
              map.triggerRepaint();
            } catch {
              /* ignore repaint after unmount */
            }
          };
          requestAnimationFrame(() => {
            repaint();
            setTimeout(repaint, 350);
            setTimeout(repaint, 800);
          });
        });

        // If CSP/worker/network blocks vector tiles from ever loading, fall back
        // gracefully to DarkLeafletMap instead of showing a black canvas.
        loadWatchdog = setTimeout(() => {
          if (!cancelled && !styleLoaded) {
            onFallbackRef.current();
          }
        }, 4000);

        map.addControl(
          new maplibregl.NavigationControl({
            showCompass: true,
            showZoom: true,
            visualizePitch: true,
          }),
          "bottom-right",
        );

        map.on("error", (ev: any) => {
          const msg = String(ev?.error?.message ?? ev?.message ?? "");
          if (/webgl|context|worker|csp|blob|failed to load/i.test(msg)) {
            onFallbackRef.current();
          }
        });

        if (typeof ResizeObserver !== "undefined" && containerRef.current) {
          resizeObserver = new ResizeObserver(() => {
            try {
              map.resize();
            } catch {
              /* ignore resize after unmount */
            }
          });
          resizeObserver.observe(containerRef.current);
        }
      } catch {
        if (!cancelled) onFallbackRef.current();
      }
    })();

    return () => {
      cancelled = true;
      if (loadWatchdog) {
        clearTimeout(loadWatchdog);
        loadWatchdog = null;
      }
      resizeObserver?.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      if (mapRef.current) {
        try {
          mapRef.current.remove();
        } catch {
          /* ignore */
        }
        mapRef.current = null;
      }
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. React live to Day / Night theme mode switches
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRef.current === targetStyle) return;
    styleRef.current = targetStyle;
    try {
      map.setStyle(targetStyle);
    } catch {
      /* ignore transient style swap errors */
    }
  }, [targetStyle]);

  // 3. React smoothly to 2D / 3D pitch toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    try {
      map.easeTo({
        pitch: is3d ? MAPLIBRE_DEFAULT_PITCH_3D : 0,
        bearing: is3d ? MAPLIBRE_DEFAULT_BEARING_3D : 0,
        duration: reduced ? 0 : 480,
      });
    } catch {
      /* ignore */
    }
  }, [is3d, reduced]);

  // 4. Sync markers + camera framing (flyTo selected pin or fitBounds)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = mapRef.current;
      if (!map) return;
      const mod = await import("maplibre-gl");
      if (cancelled || !mapRef.current) return;
      const maplibregl = (mod as any).default ?? mod;

      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      for (const m of markers) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "ilwir-map-pin-icon ilwir-maplibre-pin bg-transparent border-0 p-0 cursor-pointer";
        el.title = m.title || "Session";
        el.setAttribute("aria-label", `${m.isHosted ? "Hosted session: " : ""}${m.title || "Session"}`);
        el.innerHTML = buildSessionPinHtml({
          title: m.title || "Session",
          sportSlug: m.sportSlug,
          tone: m.tone,
          selected: m.id === selectedId,
          isJoinedOrHosted: m.isJoinedOrHosted,
          isHosted: m.isHosted,
        });
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelectRef.current(m.id);
        });

        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([m.lng, m.lat])
          .addTo(map);
        markersRef.current.push(marker);
      }

      const selectedMarker = selectedId ? markers.find((m) => m.id === selectedId) : null;
      if (selectedMarker) {
        map.flyTo({
          center: [selectedMarker.lng, selectedMarker.lat],
          zoom: Math.max(map.getZoom(), 14.2),
          pitch: is3d ? MAPLIBRE_DEFAULT_PITCH_3D : 0,
          duration: reduced ? 0 : 650,
          essential: true,
        });
        return;
      }

      const fitPoints = buildMapFitCoordinates(fitScope, center, markers, selectedId);
      if (fitPoints.length > 1) {
        const bounds = new maplibregl.LngLatBounds();
        for (const [lat, lng] of fitPoints) {
          bounds.extend([lng, lat]);
        }
        const rect = containerRef.current?.getBoundingClientRect();
        const pad = mapFitPadding(rect?.width ?? 390, rect?.height ?? 844);
        map.fitBounds(bounds, {
          padding: {
            top: pad.paddingTopLeft[1],
            left: pad.paddingTopLeft[0],
            bottom: pad.paddingBottomRight[1],
            right: pad.paddingBottomRight[0],
          },
          maxZoom: 14.2,
          duration: reduced ? 0 : 500,
        });
      } else {
        map.flyTo({
          center: [center.lng, center.lat],
          zoom: 13.2,
          pitch: is3d ? MAPLIBRE_DEFAULT_PITCH_3D : 0,
          duration: reduced ? 0 : 500,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, center.lat, center.lng, JSON.stringify(markers), selectedId, fitScope]);

  return (
    <div
      ref={containerRef}
      data-testid="maplibre-3d-canvas"
      data-engine="maplibre-gl"
      data-projection={is3d ? "3d" : "2d"}
      className="h-full w-full"
    />
  );
}
