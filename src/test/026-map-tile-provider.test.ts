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
  const tileLayers: FakeTileLayer[] = [];
  const L = {
    tileLayer(url: string, options: Record<string, unknown>) {
      const handlers = new Map<string, Set<() => void>>();
      const layer: FakeTileLayer = {
        url,
        options,
        on(event, handler) {
          const listeners = handlers.get(event) ?? new Set<() => void>();
          listeners.add(handler);
          handlers.set(event, listeners);
          return layer;
        },
        off(event, handler) {
          handlers.get(event)?.delete(handler);
          return layer;
        },
        fire(event) {
          for (const handler of handlers.get(event) ?? []) handler();
        },
      };
      tileLayers.push(layer);
      return layer;
    },
    layerGroup() {
      const layers: FakeTileLayer[] = [];
      return {
        layers,
        addLayer(layer: FakeTileLayer) {
          layers.push(layer);
          return this;
        },
        removeLayer(layer: FakeTileLayer) {
          const index = layers.indexOf(layer);
          if (index >= 0) layers.splice(index, 1);
          return this;
        },
        addTo() {
          return this;
        },
        remove() {
          layers.length = 0;
          return this;
        },
      };
    },
  };
  return { L: L as never, tileLayers };
}

describe("map tile provider", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN", "pk.fixture");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("uses the Mapbox dark raster when a public token is present", () => {
    const { L, tileLayers } = fakeLeaflet();
    const providers: string[] = [];
    const base = createBaseLayer(L, { onProviderChange: (provider) => providers.push(provider) });

    expect(tileLayers[0]?.url).toBe(
      "https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}@2x?access_token=pk.fixture",
    );
    expect(tileLayers[0]?.options).toMatchObject({
      attribution: "© Mapbox © OpenStreetMap",
      tileSize: 512,
      zoomOffset: -1,
    });
    expect(base.getActiveProvider()).toBe("mapbox");
    expect(providers).toEqual(["mapbox"]);
  });

  it("uses CARTO Dark Matter when the public token is absent", () => {
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN", "");
    const { L, tileLayers } = fakeLeaflet();
    const base = createBaseLayer(L);

    expect(tileLayers[0]?.url).toBe(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    );
    expect(tileLayers[0]?.options).toMatchObject({
      attribution: "© OpenStreetMap contributors © CARTO",
    });
    expect(base.getActiveProvider()).toBe("carto-dark");
  });

  it("switches to CARTO after more than six tile errors within five seconds", () => {
    vi.useFakeTimers();
    const { L, tileLayers } = fakeLeaflet();
    const providers: string[] = [];
    const base = createBaseLayer(L, { onProviderChange: (provider) => providers.push(provider) });

    for (let count = 0; count < 7; count += 1) tileLayers[0]?.fire("tileerror");

    expect(tileLayers).toHaveLength(2);
    expect(tileLayers[1]?.url).toBe(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    );
    expect(base.getActiveProvider()).toBe("carto-dark");
    expect(providers).toEqual(["mapbox", "carto-dark"]);
  });

  it("does not switch after only three tile errors", () => {
    const { L, tileLayers } = fakeLeaflet();
    const base = createBaseLayer(L);

    for (let count = 0; count < 3; count += 1) tileLayers[0]?.fire("tileerror");

    expect(tileLayers).toHaveLength(1);
    expect(base.getActiveProvider()).toBe("mapbox");
  });
  it("does not expose a token that is not a public Mapbox token", () => {
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN", "sk.fixture");
    const { L, tileLayers } = fakeLeaflet();
    const base = createBaseLayer(L);

    expect(tileLayers[0]?.url).toBe(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    );
    expect(tileLayers[0]?.url).not.toContain("sk.fixture");
    expect(base.getActiveProvider()).toBe("carto-dark");
  });
  it("does not switch when seven tile errors span more than five seconds", () => {
    vi.useFakeTimers();
    const { L, tileLayers } = fakeLeaflet();
    const base = createBaseLayer(L);

    for (let count = 0; count < 7; count += 1) {
      tileLayers[0]?.fire("tileerror");
      if (count < 6) vi.advanceTimersByTime(1_001);
    }

    expect(tileLayers).toHaveLength(1);
    expect(base.getActiveProvider()).toBe("mapbox");
  });
});
