// @types/leaflet declares the namespace with "export =", so the module type is the namespace.
type LeafletNamespace = typeof import("leaflet");
type LeafletTileLayer = ReturnType<LeafletNamespace["tileLayer"]>;
type LeafletLayerGroup = ReturnType<LeafletNamespace["layerGroup"]>;

export type MapTileProvider = "mapbox" | "carto-dark";

export type BaseLayerControl = LeafletLayerGroup & {
  getActiveProvider: () => MapTileProvider;
};

/** Whether ANY tile has painted: "failed" means every licensed provider errored. */
export type BaseLayerStatus = "loading" | "ready" | "failed";

export interface CreateBaseLayerOptions {
  onProviderChange?: (provider: MapTileProvider) => void;
  /**
   * Reports tile health so callers can replace a blank/black box with a
   * labelled fallback destination card instead of an empty map.
   */
  onStatusChange?: (status: BaseLayerStatus) => void;
}

const CARTO_DARK_TILES = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const CARTO_ATTRIBUTION = "© OpenStreetMap contributors © CARTO";
const MAPBOX_ATTRIBUTION = "© Mapbox © OpenStreetMap";

function createTileLayer(
  L: LeafletNamespace,
  provider: MapTileProvider,
  publicToken: string,
): LeafletTileLayer {
  if (provider === "mapbox") {
    return L.tileLayer(
      "https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}@2x?access_token=" +
        encodeURIComponent(publicToken),
      {
        attribution: MAPBOX_ATTRIBUTION,
        maxZoom: 19,
        tileSize: 512,
        zoomOffset: -1,
      },
    );
  }

  return L.tileLayer(CARTO_DARK_TILES, {
    attribution: CARTO_ATTRIBUTION,
    maxZoom: 19,
  });
}

/**
 * Creates a Leaflet layer group with the best configured dark tile source.
 * A Mapbox tile-error burst falls back to CARTO and reports the active source.
 */
export function createBaseLayer(
  L: LeafletNamespace,
  options: CreateBaseLayerOptions = {},
): BaseLayerControl {
  const configuredToken = import.meta.env.VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN?.trim() ?? "";
  const publicToken = configuredToken.startsWith("pk.") ? configuredToken : "";
  let activeProvider: MapTileProvider = publicToken ? "mapbox" : "carto-dark";
  let activeTileLayer = createTileLayer(L, activeProvider, publicToken);
  const group = L.layerGroup();
  let tileErrors: number[] = [];

  let status: BaseLayerStatus = "loading";
  let fallbackErrors: number[] = [];
  const setStatus = (next: BaseLayerStatus) => {
    if (status === next) return;
    status = next;
    options.onStatusChange?.(next);
  };
  const onTileLoad = () => setStatus("ready");

  const reportProvider = () => options.onProviderChange?.(activeProvider);
  const onTileError = () => {
    if (activeProvider !== "mapbox") {
      // Last licensed provider. If nothing has painted and errors keep
      // coming, say so honestly — callers show the fallback card.
      if (status === "ready") return;
      const now = Date.now();
      fallbackErrors = fallbackErrors.filter((t) => now - t <= 5_000);
      fallbackErrors.push(now);
      if (fallbackErrors.length >= 4) setStatus("failed");
      return;
    }

    const now = Date.now();
    tileErrors = tileErrors.filter((timestamp) => now - timestamp <= 3_000);
    tileErrors.push(now);
    // Two failures inside three seconds is enough. A missing/blocked token fails
    // every tile, and waiting for seven errors leaves the user looking at an
    // empty box for seconds. One isolated failure still keeps Mapbox.
    if (tileErrors.length < 2) return;

    activeTileLayer.off("tileerror", onTileError);
    activeTileLayer.off("tileload", onTileLoad);
    group.removeLayer(activeTileLayer);
    activeProvider = "carto-dark";
    activeTileLayer = createTileLayer(L, activeProvider, publicToken);
    activeTileLayer.on("tileerror", onTileError);
    activeTileLayer.on("tileload", onTileLoad);
    group.addLayer(activeTileLayer);
    tileErrors = [];
    reportProvider();
  };

  group.addLayer(activeTileLayer);
  activeTileLayer.on("tileerror", onTileError);
  activeTileLayer.on("tileload", onTileLoad);
  reportProvider();

  return Object.assign(group, {
    getActiveProvider: (): MapTileProvider => activeProvider,
  });
}
