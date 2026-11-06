// Shared Leaflet tile source: one authority for the session, venue and nearby maps.
// CARTO requires an API key since September 2026; never request watermarked
// keyless CARTO tiles and then treat their HTTP 200 as a healthy basemap.
// Public OSM raster is a best-effort fallback, not a production SLA.
type LeafletNamespace = typeof import("leaflet");
type LeafletTileLayer = ReturnType<LeafletNamespace["tileLayer"]>;
type LeafletLayerGroup = ReturnType<LeafletNamespace["layerGroup"]>;

export type MapTileProvider = "mapbox" | "carto-dark" | "osm";
export type BaseLayerControl = LeafletLayerGroup & {
  getActiveProvider: () => MapTileProvider;
};
export type BaseLayerStatus = "loading" | "ready" | "failed";

export interface CreateBaseLayerOptions {
  onProviderChange?: (provider: MapTileProvider) => void;
  /** "ready" means a real tile loaded, never just Leaflet map.whenReady(). */
  onStatusChange?: (status: BaseLayerStatus) => void;
}

const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = "© OpenStreetMap contributors";
const CARTO_DARK_TILES = "https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=";
const CARTO_ATTRIBUTION = "© OpenStreetMap contributors © CARTO";
const MAPBOX_ATTRIBUTION = "© Mapbox © OpenStreetMap";

function createTileLayer(
  L: LeafletNamespace,
  provider: MapTileProvider,
  mapboxToken: string,
  cartoPublicKey: string,
): LeafletTileLayer {
  if (provider === "mapbox") {
    return L.tileLayer(
      "https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}@2x?access_token=" +
        encodeURIComponent(mapboxToken),
      { attribution: MAPBOX_ATTRIBUTION, maxZoom: 19, tileSize: 512, zoomOffset: -1 },
    );
  }
  if (provider === "carto-dark") {
    return L.tileLayer(CARTO_DARK_TILES + encodeURIComponent(cartoPublicKey), {
      attribution: CARTO_ATTRIBUTION,
      maxZoom: 20,
    });
  }
  return L.tileLayer(OSM_TILES, {
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
    crossOrigin: true,
  });
}

/**
 * OpenStreetMap FIRST → keyed CARTO (if configured) only if OSM fails
 * (best effort) → explicit unavailable UI. Never conceal tile errors.
 * Always honour HTTP caching; no tile prefetch/bulk downloads.
 */
export function createBaseLayer(
  L: LeafletNamespace,
  options: CreateBaseLayerOptions = {},
): BaseLayerControl {
  const configuredToken = import.meta.env.VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN?.trim() ?? "";
  const mapboxToken = configuredToken.startsWith("pk.") ? configuredToken : "";
  const cartoPublicKey = import.meta.env.VITE_CARTO_BASEMAP_PUBLIC_KEY?.trim() ?? "";
  // Owner choice: the interactive basemap is OSM-first, regardless of any
  // configured Mapbox token. Keyed CARTO is an optional outage fallback.
  let activeProvider: MapTileProvider = "osm";
  let activeTileLayer = createTileLayer(L, activeProvider, mapboxToken, cartoPublicKey);
  const group = L.layerGroup();
  const tileErrors: number[] = [];
  let status: BaseLayerStatus = "loading";

  const setStatus = (next: BaseLayerStatus) => {
    if (status === next) return;
    status = next;
    options.onStatusChange?.(next);
  };

  const onTileLoad = () => {
    tileErrors.length = 0;
    setStatus("ready");
  };
  const reportProvider = () => options.onProviderChange?.(activeProvider);

  const switchProvider = (next: MapTileProvider) => {
    activeTileLayer.off("tileerror", onTileError);
    activeTileLayer.off("tileload", onTileLoad);
    group.removeLayer(activeTileLayer);
    activeProvider = next;
    tileErrors.length = 0;
    setStatus("loading");
    activeTileLayer = createTileLayer(L, next, mapboxToken, cartoPublicKey);
    activeTileLayer.on("tileerror", onTileError);
    activeTileLayer.on("tileload", onTileLoad);
    group.addLayer(activeTileLayer);
    reportProvider();
  };

  const onTileError = () => {
    // A single isolated failure does not invalidate an already-painted map.
    if (status === "ready") return;
    const now = Date.now();
    while (tileErrors.length && now - tileErrors[0] > 5_000) tileErrors.shift();
    tileErrors.push(now);
    if (activeProvider === "osm") {
      if (tileErrors.length >= 4) {
        if (cartoPublicKey) switchProvider("carto-dark");
        else setStatus("failed");
      }
      return;
    }
    // Do not retry Mapbox basemap tiles: OSM-first is the site policy.
    if (tileErrors.length >= 3) setStatus("failed");
  };

  group.addLayer(activeTileLayer);
  activeTileLayer.on("tileerror", onTileError);
  activeTileLayer.on("tileload", onTileLoad);
  reportProvider();

  return Object.assign(group, {
    getActiveProvider: (): MapTileProvider => activeProvider,
  });
}
