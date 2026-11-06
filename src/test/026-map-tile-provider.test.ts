import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBaseLayer } from "@/lib/map/tile-provider";

type FakeTileLayer = {
  url: string;
  options: Record<string, unknown>;
  on: (event: string, handler: () => void) => FakeTileLayer;
  off: (event: string, handler: () => void) => FakeTileLayer;
  fire: (event: string) => void;
};

function fakeLeaflet() {
  const layers: FakeTileLayer[] = [];
  const L = {
    tileLayer(url: string, options: Record<string, unknown>) {
      const handlers = new Map<string, Set<() => void>>();
      const layer: FakeTileLayer = {
        url,
        options,
        on(event, handler) {
          const h = handlers.get(event) ?? new Set<() => void>();
          h.add(handler);
          handlers.set(event, h);
          return layer;
        },
        off(event, handler) {
          handlers.get(event)?.delete(handler);
          return layer;
        },
        fire(event) {
          for (const f of handlers.get(event) ?? []) f();
        },
      };
      layers.push(layer);
      return layer;
    },
    layerGroup() {
      const contained: FakeTileLayer[] = [];
      return {
        addLayer(layer: FakeTileLayer) {
          contained.push(layer);
          return this;
        },
        removeLayer(layer: FakeTileLayer) {
          const i = contained.indexOf(layer);
          if (i >= 0) contained.splice(i, 1);
          return this;
        },
      };
    },
  };
  return { L: L as never, layers };
}

describe("OSM-first session basemap — provider health, attribution and fallback", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN", "pk.configured-but-not-used");
    vi.stubEnv("VITE_CARTO_BASEMAP_PUBLIC_KEY", "");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("always starts with OpenStreetMap even when a Mapbox token exists", () => {
    const { L, layers } = fakeLeaflet();
    const providers: string[] = [];
    const states: string[] = [];
    const base = createBaseLayer(L, {
      onProviderChange: (p) => providers.push(p),
      onStatusChange: (s) => states.push(s),
    });
    expect(layers[0]?.url).toBe("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
    expect(layers[0]?.options.attribution).toBe("© OpenStreetMap contributors");
    expect(base.getActiveProvider()).toBe("osm");
    expect(providers).toEqual(["osm"]);
    expect(states).toEqual([]);
    layers[0].fire("tileload");
    expect(states).toEqual(["ready"]);
  });

  it("does not request unlicensed keyless CARTO or Mapbox on an OSM outage", () => {
    const { L, layers } = fakeLeaflet();
    const states: string[] = [];
    createBaseLayer(L, { onStatusChange: (s) => states.push(s) });
    for (let i = 0; i < 3; i++) layers[0].fire("tileerror");
    expect(states).toEqual([]);
    layers[0].fire("tileerror");
    expect(states).toEqual(["failed"]);
    expect(layers).toHaveLength(1);
  });

  it("falls from OSM to keyed CARTO on repeated tile errors", () => {
    vi.stubEnv("VITE_CARTO_BASEMAP_PUBLIC_KEY", "pub fixture+1");
    const { L, layers } = fakeLeaflet();
    const base = createBaseLayer(L);
    for (let i = 0; i < 4; i++) layers[0].fire("tileerror");
    expect(base.getActiveProvider()).toBe("carto-dark");
    expect(layers[1]?.url).toBe(
      "https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=pub%20fixture%2B1",
    );
  });

  it("surfaces failure after the secondary keyed provider also fails", () => {
    vi.stubEnv("VITE_CARTO_BASEMAP_PUBLIC_KEY", "fixture");
    const { L, layers } = fakeLeaflet();
    const status: string[] = [];
    createBaseLayer(L, { onStatusChange: (s) => status.push(s) });
    for (let i = 0; i < 4; i++) layers[0].fire("tileerror");
    for (let i = 0; i < 3; i++) layers[1].fire("tileerror");
    expect(status).toEqual(["failed"]);
    expect(layers).toHaveLength(2);
  });

  it("never reports ready from Leaflet initialisation alone", () => {
    const { L, layers } = fakeLeaflet();
    const states: string[] = [];
    createBaseLayer(L, { onStatusChange: (s) => states.push(s) });
    expect(states).toEqual([]);
    layers[0].fire("tileload");
    expect(states).toEqual(["ready"]);
  });

  it("a healthy loaded tile is not invalidated by one later transient failure", () => {
    const { L, layers } = fakeLeaflet();
    const states: string[] = [];
    createBaseLayer(L, { onStatusChange: (s) => states.push(s) });
    layers[0].fire("tileload");
    layers[0].fire("tileerror");
    expect(states).toEqual(["ready"]);
    expect(layers).toHaveLength(1);
  });

  it("resets isolated failures after the error time window", () => {
    vi.useFakeTimers();
    const { L, layers } = fakeLeaflet();
    const states: string[] = [];
    createBaseLayer(L, { onStatusChange: (s) => states.push(s) });
    layers[0].fire("tileerror");
    vi.advanceTimersByTime(5_001);
    layers[0].fire("tileerror");
    expect(states).toEqual([]);
  });
});
