import { useEffect, useRef, useState } from "react";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Crosshair, Globe, Layers, Moon, Sun } from "lucide-react";
import {
  MAPLIBRE_STYLE_DAY,
  MAPLIBRE_STYLE_NIGHT,
  hasWebGLSupport,
} from "@/components/map/MapLibreDiscoveryMap";
import { useThemePrefsStore } from "@/lib/theme-prefs";
import { escapeHtml } from "@/lib/escape-html";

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
  sport?: string | null;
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

function sportGlyphSvg(sport?: string | null): string {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("badminton") || s.includes("pickle") || s.includes("padel") || s.includes("tennis")) {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fef3c7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="14" cy="10" r="6"/><path d="M9.5 14.5 4 20"/><path d="M12 7v6"/><path d="M9 10h6"/></svg>`;
  }
  if (s.includes("run") || s.includes("jog") || s.includes("trail") || s.includes("hike")) {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fef3c7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="14" cy="5" r="2"/><path d="M9 20l2-5 3 2v4"/><path d="M7 13l4-3 3 2 4-2"/></svg>`;
  }
  // Football / futsal / default pitch star-ball glyph
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fef3c7" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="12,7.5 15.8,10.3 14.3,14.8 9.7,14.8 8.2,10.3" fill="rgba(254,243,199,0.22)"/></svg>`;
}

function prayerDomeSvg(isSurau: boolean): string {
  const fill = isSurau ? "#10b981" : "#f59e0b";
  const stroke = isSurau ? "#ecfdf5" : "#fef3c7";
  return `<svg width="28" height="34" viewBox="0 0 28 34" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M14 2C8.477 2 4 6.477 4 12c0 6.8 10 19.5 10 19.5S24 18.8 24 12C24 6.477 19.523 2 14 2Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
    <path d="M14 7.2c-2.6 1.5-4.2 3.3-4.2 5.4h8.4c0-2.1-1.6-3.9-4.2-5.4Z" fill="${stroke}"/>
    <rect x="9.5" y="13.2" width="9" height="4.2" rx="1" fill="${stroke}"/>
    <circle cx="14" cy="5.5" r="1" fill="${stroke}"/>
  </svg>`;
}

export function IlwirLuxuryMap({
  lat,
  lng,
  title,
  sport,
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
  const autoTheme: LuxuryMapTheme = appTheme === "day" ? "light" : "dark";
  const manualThemeOverrideRef = useRef(false);

  const [projection, setProjection] = useState<LuxuryMapProjection>(() =>
    readSavedPref("ilwir:map:proj", ["2d", "3d", "earth"] as const, "3d"),
  );
  const [mapTheme, setMapTheme] = useState<LuxuryMapTheme>(autoTheme);
  const [ready, setReady] = useState(false);

  // Sync map tile theme automatically when the user switches app Light/Dark mode
  useEffect(() => {
    if (!manualThemeOverrideRef.current) {
      setMapTheme(autoTheme);
    }
  }, [autoTheme]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const routeCoordsRef = useRef<Array<[number, number]> | null>(routeCoords ?? null);
  routeCoordsRef.current = routeCoords ?? null;
  const lastFittedRouteSigRef = useRef<string | null>(null);
  const dashRafRef = useRef<number | null>(null);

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
    manualThemeOverrideRef.current = true;
    setMapTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const handleRecenter = async () => {
    const map = mapRef.current;
    if (!map || !ready) return;
    try {
      const coords = routeCoordsRef.current;
      if (Array.isArray(coords) && coords.length >= 2) {
        const mod = await import("maplibre-gl");
        const maplibregl: any = (mod as any).default ?? mod;
        const bounds = new maplibregl.LngLatBounds();
        for (const pt of coords) bounds.extend(pt);
        map.fitBounds(bounds, {
          padding: { top: 68, right: 44, bottom: 68, left: 44 },
          maxZoom: 16,
          duration: 500,
        });
      } else {
        map.easeTo({
          center: [lng, lat],
          zoom: 15,
          pitch: projection === "3d" ? 55 : 0,
          bearing: projection === "3d" ? -15 : 0,
          duration: 500,
        });
      }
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

  const installRouteLayers = (mapInstance: any, coords: Array<[number, number]>) => {
    const geojson = {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: coords },
    };
    const existingSrc = mapInstance.getSource("ilwir-route");
    if (existingSrc) {
      existingSrc.setData(geojson);
      return;
    }
    mapInstance.addSource("ilwir-route", { type: "geojson", data: geojson });
    mapInstance.addLayer({
      id: "ilwir-route-glow",
      type: "line",
      source: "ilwir-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#10b981",
        "line-width": 12,
        "line-opacity": 0.34,
        "line-blur": 6,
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
        "line-opacity": 0.96,
      },
    });
    mapInstance.addLayer({
      id: "ilwir-route-dash",
      type: "line",
      source: "ilwir-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#fef3c7",
        "line-width": 2.4,
        "line-opacity": 0.9,
        "line-dasharray": [0, 4, 3],
      },
    });
  };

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
        // Critical: load MapLibre stylesheet so `.maplibregl-marker` anchors accurately
        await import("maplibre-gl/dist/maplibre-gl.css");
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
            installRouteLayers(mapInstance, coords);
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
      if (dashRafRef.current !== null) {
        cancelAnimationFrame(dashRafRef.current);
        dashRafRef.current = null;
      }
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
    // Re-init only on mount; style/pitch switch happens dynamically below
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projection, mapTheme, ready]);

  // Animate glowing dashed route line cleanly when a route is active
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !Array.isArray(routeCoords) || routeCoords.length < 2) {
      if (dashRafRef.current !== null) {
        cancelAnimationFrame(dashRafRef.current);
        dashRafRef.current = null;
      }
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const dashSeq: number[][] = [
      [0, 4, 3],
      [0.5, 4, 2.5],
      [1, 4, 2],
      [1.5, 4, 1.5],
      [2, 4, 1],
      [2.5, 4, 0.5],
      [3, 4, 0],
      [0, 0.5, 3, 3.5],
      [0, 1, 3, 3],
      [0, 1.5, 3, 2.5],
      [0, 2, 3, 2],
      [0, 2.5, 3, 1.5],
      [0, 3, 3, 1],
      [0, 3.5, 3, 0.5],
    ];
    let step = 0;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (ts - lastTs >= 90) {
        lastTs = ts;
        step = (step + 1) % dashSeq.length;
        try {
          if (map.isStyleLoaded() && map.getLayer("ilwir-route-dash")) {
            map.setPaintProperty("ilwir-route-dash", "line-dasharray", dashSeq[step]);
          }
        } catch {
          /* ignore style transition */
        }
      }
      dashRafRef.current = requestAnimationFrame(tick);
    };
    dashRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (dashRafRef.current !== null) {
        cancelAnimationFrame(dashRafRef.current);
        dashRafRef.current = null;
      }
    };
  }, [routeCoords, ready, projection, mapTheme]);

  // Sync markers (sport venue + "You" GPS beacon + sculpted Masjid/Surau pins) and glowing Emerald route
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

      // Venue marker (glowing pulsing sport icon pin, anchored dead-center)
      const venueEl = document.createElement("div");
      venueEl.className = "ilwir-luxury-venue-pin";
      venueEl.style.cssText =
        "width:36px;height:36px;border-radius:9999px;background:linear-gradient(135deg,#059669,#10b981);border:2.5px solid #fef3c7;box-shadow:0 0 0 8px rgba(16,185,129,0.28),0 8px 22px rgba(0,0,0,0.55);display:grid;place-items:center;cursor:pointer;";
      venueEl.innerHTML = sportGlyphSvg(sport);
      venueEl.title = title;
      const venueMarker = new maplibregl.Marker({
        element: venueEl,
        anchor: "center",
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

      // User origin GPS beacon ("You" pill + pulsing emerald ring)
      if (typeof userLat === "number" && typeof userLng === "number") {
        const userWrap = document.createElement("div");
        userWrap.style.cssText =
          "display:flex;align-items:center;gap:5px;pointer-events:none;";
        const dot = document.createElement("span");
        dot.style.cssText =
          "width:14px;height:14px;border-radius:9999px;background:#ffffff;border:3px solid #10b981;box-shadow:0 0 0 6px rgba(52,211,153,0.35);flex-shrink:0;";
        const label = document.createElement("span");
        label.textContent = "You";
        label.style.cssText =
          "background:rgba(6,24,18,0.92);color:#ecfdf5;border:1px solid rgba(52,211,153,0.55);border-radius:9999px;padding:1px 7px;font-size:10px;font-weight:700;letter-spacing:0.06em;box-shadow:0 4px 10px rgba(0,0,0,0.45);";
        userWrap.appendChild(dot);
        userWrap.appendChild(label);
        const uMarker = new maplibregl.Marker({ element: userWrap, anchor: "center" })
          .setLngLat([userLng, userLat])
          .addTo(map);
        markersRef.current.push(uMarker);
      }

      // Sculpted Masjid & Surau dome SVG pins (anchored at pin tip)
      if (showPrayerPins && prayerPins.length > 0) {
        for (const pin of prayerPins) {
          const isSurau = pin.kind === "surau";
          const pinEl = document.createElement("button");
          pinEl.type = "button";
          pinEl.setAttribute(
            "aria-label",
            `${pin.name} (${isSurau ? "Surau" : "Mosque"}, ${pin.distance_m}m)`,
          );
          pinEl.style.cssText =
            "background:transparent;border:0;padding:0;cursor:pointer;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.45));line-height:0;";
          pinEl.innerHTML = prayerDomeSvg(isSurau);

          const distLabel =
            pin.distance_m >= 1000
              ? `${(pin.distance_m / 1000).toFixed(1)} km`
              : `${pin.distance_m} m`;
          const levelLine = pin.level ? ` · Level ${escapeHtml(pin.level)}` : "";
          const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}`;
          const popupHtml = `<div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;max-width:210px;">
            <div style="font-weight:700;">${escapeHtml(pin.name)}</div>
            <div style="font-size:11px;color:#475569;margin-top:2px;">${isSurau ? "Surau / Prayer room" : "Mosque"} · ${distLabel}${levelLine}</div>
            <a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:700;color:#047857;text-decoration:underline;">Directions →</a>
          </div>`;

          const m = new maplibregl.Marker({ element: pinEl, anchor: "bottom" })
            .setLngLat([pin.lng, pin.lat])
            .setPopup(new maplibregl.Popup({ offset: 22 }).setHTML(popupHtml))
            .addTo(map);
          markersRef.current.push(m);
        }
      }

      // Dual-layer glowing Emerald route (decoupled from continuous GPS re-fitting)
      const applyRoute = () => {
        if (!map.isStyleLoaded()) return;
        const hasRoute = Array.isArray(routeCoords) && routeCoords.length >= 2;
        if (hasRoute) {
          installRouteLayers(map, routeCoords!);
          const sig = `${routeCoords!.length}:${routeCoords![0][0].toFixed(3)},${routeCoords![0][1].toFixed(3)}:${routeCoords![routeCoords!.length - 1][0].toFixed(3)},${routeCoords![routeCoords!.length - 1][1].toFixed(3)}`;
          if (lastFittedRouteSigRef.current !== sig) {
            lastFittedRouteSigRef.current = sig;
            const bounds = new maplibregl.LngLatBounds();
            for (const pt of routeCoords!) bounds.extend(pt);
            map.fitBounds(bounds, {
              padding: { top: 68, right: 44, bottom: 68, left: 44 },
              maxZoom: 16,
              duration: 500,
            });
          }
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
  }, [lat, lng, title, sport, userLat, userLng, routeCoords, prayerPins, showPrayerPins, draggableVenue, ready, projection, mapTheme]);

  const isLightHud = mapTheme === "light" && projection !== "earth";

  return (
    <div className={`relative h-full w-full isolate z-0 ${className}`}>
      <div
        ref={containerRef}
        className="h-full w-full"
        role="region"
        aria-label={`Interactive 3D map for ${title}`}
      />

      {/* Top-left floating luxury projection + theme + recenter controls */}
      <div
        data-testid="luxury-map-controls"
        className={`pointer-events-auto absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-1 rounded-2xl border p-1 text-[10px] font-bold uppercase tracking-[0.12em] shadow-lg backdrop-blur-md ${
          isLightHud
            ? "border-slate-900/15 bg-white/90 text-slate-900"
            : "border-white/15 bg-black/75 text-white"
        }`}
      >
        {(["2d", "3d", "earth"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => persistProjection(mode)}
            aria-pressed={projection === mode}
            className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 transition ${
              projection === mode
                ? "bg-emerald-500 text-slate-950 shadow"
                : isLightHud
                  ? "text-slate-700 hover:text-slate-950"
                  : "text-white/80 hover:text-white"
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
            className={`ml-0.5 grid h-7 w-7 place-items-center rounded-full border ${
              isLightHud
                ? "border-slate-900/15 bg-slate-100 text-amber-600 hover:bg-slate-200"
                : "border-white/15 bg-white/10 text-amber-300 hover:bg-white/20"
            }`}
          >
            {mapTheme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleRecenter()}
          aria-label="Recenter map"
          title="Recenter map"
          className={`grid h-7 w-7 place-items-center rounded-full border ${
            isLightHud
              ? "border-slate-900/15 bg-slate-100 text-emerald-700 hover:bg-slate-200"
              : "border-white/15 bg-white/10 text-emerald-300 hover:bg-white/20"
          }`}
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
