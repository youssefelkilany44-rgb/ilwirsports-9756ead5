import { useEffect, useRef, useState } from "react";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Globe, Layers, Moon, Sun } from "lucide-react";
import {
  MAPLIBRE_STYLE_DAY,
  MAPLIBRE_STYLE_NIGHT,
  hasWebGLSupport,
} from "@/components/map/MapLibreDiscoveryMap";
import { useThemePrefsStore } from "@/lib/theme-prefs";

export type LuxuryMapProjection = "2d" | "3d" | "earth";
export type LuxuryMapTheme = "dark" | "light";

export type LuxuryPrayerPin = {
  name: string;
  lat: number;
  lng: number;
  distance_m: number;
  kind?: "mosque" | "surau";
  level?: string | null;
  osm_url?: string;
};

export interface IlwirLuxuryMapProps {
  lat: number;
  lng: number;
  title: string;
  userLat?: number | null;
  userLng?: number | null;
  /** GeoJSON LineString coordinates `[[lng, lat], ...]` for the glowing road route. */
  routeCoords?: Array<[number, number]> | null;
  prayerPins?: LuxuryPrayerPin[];
  showPrayerPins?: boolean;
  draggableVenue?: boolean;
  onVenueDragEnd?: (lat: number, lng: number) => void;
  onLoad?: () => void;
  onFallback?: () => void;
  className?: string;
}

const EARTH_STYLE: Record<string, unknown> = {
  version: 8,
  sources: {
    "esri-world-imagery": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© Esri, Maxar, Earthstar Geographics",
    },
    "carto-labels": {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    { id: "esri-imagery-layer", type: "raster", source: "esri-world-imagery" },
    {
      id: "carto-labels-layer",
      type: "raster",
      source: "carto-labels",
      paint: { "raster-opacity": 0.9 },
    },
  ],
};

function readSavedPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key) as T | null;
    if (raw && allowed.includes(raw)) return raw;
  } catch {
    /* ignore */
  }
  return fallback;
}

export function IlwirLuxuryMap({
  lat,
  lng,
  title,
  userLat,
  userLng,
  routeCoords,
  prayerPins = [],
  showPrayerPins = true,
  draggableVenue = false,
  onVenueDragEnd,
  onLoad,
  onFallback,
  className = "",
}: IlwirLuxuryMapProps) {
  const appTheme = useThemePrefsStore((s) => s.mode);
  const defaultTheme: LuxuryMapTheme = appTheme === "day" ? "light" : "dark";

  const [projection, setProjection] = useState<LuxuryMapProjection>(() =>
    readSavedPref("ilwir:map:proj", ["2d", "3d", "earth"] as const, "3d"),
  );
  const [mapTheme, setMapTheme] = useState<LuxuryMapTheme>(() =>
    readSavedPref("ilwir:map:theme", ["dark", "light"] as const, defaultTheme),
  );
  const [ready, setReady] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const routeCoordsRef = useRef<Array<[number, number]> | null>(routeCoords ?? null);
  routeCoordsRef.current = routeCoords ?? null;
  const onDragRef = useRef(onVenueDragEnd);
  onDragRef.current = onVenueDragEnd;
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;
  const onFallbackRef = useRef(onFallback);
  onFallbackRef.current = onFallback;

  const persistProjection = (next: LuxuryMapProjection) => {
    setProjection(next);
    try {
      window.localStorage.setItem("ilwir:map:proj", next);
    } catch {
      /* ignore */
    }
  };
  const toggleTheme = () => {
    const next: LuxuryMapTheme = mapTheme === "dark" ? "light" : "dark";
    setMapTheme(next);
    try {
      window.localStorage.setItem("ilwir:map:theme", next);
    } catch {
      /* ignore */
    }
  };

  // Resolve active style
  const styleSpec: string | Record<string, unknown> =
    projection === "earth"
      ? EARTH_STYLE
      : mapTheme === "light"
        ? MAPLIBRE_STYLE_DAY
        : MAPLIBRE_STYLE_NIGHT;

  // Mount MapLibre GL instance
  useEffect(() => {
    if (!hasWebGLSupport()) {
      onFallbackRef.current?.();
      return;
    }
    let cancelled = false;
    let mapInstance: any = null;

    (async () => {
      try {
        const mod = await import("maplibre-gl");
        const maplibregl: any = (mod as any).default ?? mod;
        if (typeof maplibregl.setWorkerUrl === "function") {
          maplibregl.setWorkerUrl(maplibreWorkerUrl);
        }
        if (cancelled || !containerRef.current) return;

        mapInstance = new maplibregl.Map({
          container: containerRef.current,
          style: styleSpec,
          center: [lng, lat],
          zoom: 15,
          pitch: projection === "3d" ? 55 : 0,
          bearing: projection === "3d" ? -15 : 0,
          attributionControl: false,
        });

        mapInstance.on("error", () => {
          // Non-fatal tile warnings shouldn't crash; only fallback if never loaded.
        });

        mapInstance.on("load", () => {
          if (cancelled) return;
          setReady(true);
          onLoadRef.current?.();
        });

        // Re-apply glowing Emerald route after any setStyle() switch (2D/3D/Earth or Dark/Light)
        mapInstance.on("style.load", () => {
          if (cancelled) return;
          const coords = routeCoordsRef.current;
          if (!Array.isArray(coords) || coords.length < 2) return;
          try {
            const geojson = {
              type: "Feature" as const,
              properties: {},
              geometry: { type: "LineString" as const, coordinates: coords },
            };
            const existingSrc = mapInstance.getSource("ilwir-route");
            if (existingSrc) {
              existingSrc.setData(geojson);
            } else {
              mapInstance.addSource("ilwir-route", { type: "geojson", data: geojson });
              mapInstance.addLayer({
                id: "ilwir-route-glow",
                type: "line",
                source: "ilwir-route",
                layout: { "line-cap": "round", "line-join": "round" },
                paint: {
                  "line-color": "#10b981",
                  "line-width": 11,
                  "line-opacity": 0.32,
                  "line-blur": 5,
                },
              });
              mapInstance.addLayer({
                id: "ilwir-route-core",
                type: "line",
                source: "ilwir-route",
                layout: { "line-cap": "round", "line-join": "round" },
                paint: {
                  "line-color": "#34d399",
                  "line-width": 4.5,
                  "line-opacity": 0.98,
                },
              });
            }
          } catch {
            /* ignore style race */
          }
        });

        mapRef.current = mapInstance;
      } catch {
        if (!cancelled) onFallbackRef.current?.();
      }
    })();

    return () => {
      cancelled = true;
      for (const m of markersRef.current) {
        try {
          m.remove();
        } catch {
          /* ignore */
        }
      }
      markersRef.current = [];
      if (mapInstance) {
        try {
          mapInstance.remove();
        } catch {
          /* ignore */
        }
      }
      mapRef.current = null;
      setReady(false);
    };
    // Re-init only when coordinates mount; style/pitch switch happens dynamically below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dynamically switch style + pitch/bearing when projection or theme changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    try {
      map.setStyle(styleSpec);
      map.easeTo({
        pitch: projection === "3d" ? 55 : 0,
        bearing: projection === "3d" ? -15 : 0,
        duration: 450,
      });
    } catch {
      /* ignore */
    }
  }, [projection, mapTheme, ready]);

  // Sync markers (venue + user + Masjid/Surau pins) and Uber/Grab glowing Emerald route
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    let disposed = false;
    const drawOverlay = async () => {
      const mod = await import("maplibre-gl");
      const maplibregl: any = (mod as any).default ?? mod;
      if (disposed || !mapRef.current) return;

      // Clear previous markers
      for (const m of markersRef.current) {
        try {
          m.remove();
        } catch {
          /* ignore */
        }
      }
      markersRef.current = [];

      // Venue marker (pulsing emerald/gold luxury pin)
      const venueEl = document.createElement("div");
      venueEl.className = "ilwir-luxury-venue-pin";
      venueEl.style.cssText =
        "width:22px;height:22px;border-radius:9999px;background:#10b981;border:3px solid #fef3c7;box-shadow:0 0 0 6px rgba(16,185,129,0.28),0 6px 18px rgba(0,0,0,0.55);cursor:pointer;";
      venueEl.title = title;
      const venueMarker = new maplibregl.Marker({
        element: venueEl,
        draggable: draggableVenue,
      })
        .setLngLat([lng, lat])
        .addTo(map);
      if (draggableVenue) {
        venueMarker.on("dragend", () => {
          const p = venueMarker.getLngLat();
          onDragRef.current?.(p.lat, p.lng);
        });
      }
      markersRef.current.push(venueMarker);

      // User origin dot
      if (typeof userLat === "number" && typeof userLng === "number") {
        const userEl = document.createElement("div");
        userEl.style.cssText =
          "width:14px;height:14px;border-radius:9999px;background:#ffffff;border:3px solid #10b981;box-shadow:0 0 0 6px rgba(52,211,153,0.3);";
        const uMarker = new maplibregl.Marker({ element: userEl })
          .setLngLat([userLng, userLat])
          .addTo(map);
        markersRef.current.push(uMarker);
      }

      // Masjid & Surau pins
      if (showPrayerPins && prayerPins.length > 0) {
        for (const pin of prayerPins) {
          const isSurau = pin.kind === "surau";
          const pinEl = document.createElement("button");
          pinEl.type = "button";
          pinEl.setAttribute(
            "aria-label",
            `${pin.name} (${isSurau ? "Surau" : "Mosque"}, ${pin.distance_m}m)`,
          );
          pinEl.style.cssText = isSurau
            ? "width:28px;height:28px;border-radius:9999px;background:rgba(16,185,129,0.92);border:2px solid #fde68a;color:#052e16;font-size:11px;font-weight:800;display:grid;place-items:center;box-shadow:0 4px 12px rgba(0,0,0,0.45);cursor:pointer;"
            : "width:30px;height:30px;border-radius:9999px;background:rgba(245,158,11,0.95);border:2px solid #fef3c7;color:#0f172a;font-size:12px;font-weight:800;display:grid;place-items:center;box-shadow:0 4px 12px rgba(0,0,0,0.45);cursor:pointer;";
          pinEl.textContent = isSurau ? "S" : "M";

          const distLabel =
            pin.distance_m >= 1000
              ? `${(pin.distance_m / 1000).toFixed(1)} km`
              : `${pin.distance_m} m`;
          const levelLine = pin.level ? ` · Level ${pin.level}` : "";
          const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}`;
          const popupHtml = `<div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;max-width:210px;">
            <div style="font-weight:700;">${pin.name.replace(/</g, "&lt;")}</div>
            <div style="font-size:11px;color:#475569;margin-top:2px;">${isSurau ? "Surau / Prayer room" : "Mosque"} · ${distLabel}${levelLine}</div>
            <a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:700;color:#047857;text-decoration:underline;">Directions →</a>
          </div>`;

          const m = new maplibregl.Marker({ element: pinEl })
            .setLngLat([pin.lng, pin.lat])
            .setPopup(new maplibregl.Popup({ offset: 18 }).setHTML(popupHtml))
            .addTo(map);
          markersRef.current.push(m);
        }
      }

      // Dual-layer glowing Emerald route (Uber/Grab style)
      const applyRoute = () => {
        if (!map.isStyleLoaded()) return;
        const hasRoute = Array.isArray(routeCoords) && routeCoords.length >= 2;
        const geojson = {
          type: "Feature" as const,
          properties: {},
          geometry: {
            type: "LineString" as const,
            coordinates: hasRoute ? routeCoords : [],
          },
        };
        const existingSrc = map.getSource("ilwir-route");
        if (existingSrc) {
          existingSrc.setData(geojson);
        } else if (hasRoute) {
          map.addSource("ilwir-route", { type: "geojson", data: geojson });
          map.addLayer({
            id: "ilwir-route-glow",
            type: "line",
            source: "ilwir-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#10b981",
              "line-width": 11,
              "line-opacity": 0.32,
              "line-blur": 5,
            },
          });
          map.addLayer({
            id: "ilwir-route-core",
            type: "line",
            source: "ilwir-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#34d399",
              "line-width": 4.5,
              "line-opacity": 0.98,
            },
          });
        }

        if (hasRoute) {
          const bounds = new maplibregl.LngLatBounds();
          for (const pt of routeCoords!) bounds.extend(pt);
          map.fitBounds(bounds, {
            padding: { top: 68, right: 44, bottom: 68, left: 44 },
            maxZoom: 16,
            duration: 500,
          });
        }
      };

      if (map.isStyleLoaded()) {
        applyRoute();
      } else {
        map.once("style.load", applyRoute);
      }
    };

    void drawOverlay();
    return () => {
      disposed = true;
    };
  }, [lat, lng, title, userLat, userLng, routeCoords, prayerPins, showPrayerPins, draggableVenue, ready, projection, mapTheme]);

  return (
    <div className={`relative h-full w-full isolate z-0 ${className}`}>
      <div
        ref={containerRef}
        className="h-full w-full"
        role="region"
        aria-label={`Interactive 3D map for ${title}`}
      />

      {/* Top-left floating luxury projection + theme controls (clamped inside isolated z-10) */}
      <div
        data-testid="luxury-map-controls"
        className="pointer-events-auto absolute left-3 top-3 z-10 flex items-center gap-1 rounded-full border border-white/15 bg-black/70 p-1 text-[10px] font-bold uppercase tracking-[0.12em] text-pearl shadow-lg backdrop-blur-md"
      >
        {(["2d", "3d", "earth"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => persistProjection(mode)}
            aria-pressed={projection === mode}
            className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 transition ${
              projection === mode
                ? "bg-emerald-500 text-onyx shadow"
                : "text-pearl/80 hover:text-pearl"
            }`}
          >
            {mode === "earth" ? <Globe className="h-3 w-3" /> : mode === "3d" ? <Layers className="h-3 w-3" /> : null}
            {mode.toUpperCase()}
          </button>
        ))}
        {projection !== "earth" && (
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={mapTheme === "dark" ? "Switch map to light theme" : "Switch map to dark theme"}
            className="ml-0.5 grid h-7 w-7 place-items-center rounded-full border border-white/15 bg-white/5 text-gold hover:bg-white/15"
          >
            {mapTheme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}
