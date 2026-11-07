// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VenueLiveMapCard } from "@/components/sessions/VenueLiveMapCard";

const mocks = vi.hoisted(() => {
  const marker = {
    addTo: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    getElement: vi.fn(() => null),
    getLatLng: vi.fn(() => ({ lat: 3.15, lng: 101.7 })),
  };
  const map = {
    setView: vi.fn().mockReturnThis(),
    flyTo: vi.fn(), remove: vi.fn(), invalidateSize: vi.fn(),
  };
  return {
    map, marker, makeMap: vi.fn(() => map),
    makeMarker: vi.fn(() => marker),
    callbacks: [] as Array<(status: "loading" | "ready" | "failed") => void>,
  };
});
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/venue-stats.functions", () => ({ getVenueLiveStatsFn: vi.fn(async () => null) }));
vi.mock("@/lib/venue-amenities.functions", () => ({ getVenueAmenitiesFn: vi.fn(async () => null) }));
vi.mock("@/lib/map-directions.functions", () => ({ getMapDirections: vi.fn() }));
vi.mock("@/lib/map/route-layer", () => ({ routePolyline: () => ({ isRealRoute: false, style: {} }) }));
vi.mock("@/lib/leaflet-resize", () => ({
  attachResizeListeners: () => vi.fn(), createInvalidator: () => vi.fn(),
}));
vi.mock("leaflet/dist/leaflet.css", () => ({}));
vi.mock("leaflet", () => ({ default: {
  map: mocks.makeMap,
  control: { zoom: () => ({ addTo: vi.fn() }) },
  layerGroup: () => ({ addTo: vi.fn().mockReturnThis(), remove: vi.fn() }),
  circle: () => ({ addTo: vi.fn() }),
  divIcon: vi.fn(), marker: mocks.makeMarker,
} }));
vi.mock("@/lib/map/tile-provider", () => ({
  createBaseLayer: (_: unknown, options: { onStatusChange: (s: "loading" | "ready" | "failed") => void }) => {
    mocks.callbacks.push(options.onStatusChange);
    return { addTo: vi.fn() };
  },
}));

const venue = { venueName: "Map fixture", lat: 3.139, lng: 101.6869, sportId: "futsal" };
function mountMap(onPinMove = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const onStatus = vi.fn();
  const view = (lat: number | null, lng: number | null) => (
    <QueryClientProvider client={client}>
      <VenueLiveMapCard {...venue} lat={lat} lng={lng} onPinMove={onPinMove} onMapStatusChange={onStatus} />
    </QueryClientProvider>
  );
  return { ...render(view(venue.lat, venue.lng)), view, onStatus };
}
beforeEach(() => { vi.clearAllMocks(); mocks.callbacks.length = 0; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("venue map lifecycle", () => {
  it("keeps painted tiles ready and redraws the pin after a drag or venue change", async () => {
    const onPinMove = vi.fn();
    const result = mountMap(onPinMove);
    await waitFor(() => expect(mocks.callbacks).toHaveLength(1));
    act(() => mocks.callbacks[0]("ready"));
    const drag = mocks.marker.on.mock.calls.find(([event]) => event === "dragend")?.[1];
    expect(drag).toBeTypeOf("function");
    act(() => drag?.());
    expect(onPinMove).toHaveBeenCalledWith(3.15, 101.7);
    result.rerender(result.view(3.15, 101.7));
    await act(async () => {});
    expect(result.onStatus.mock.calls.at(-1)?.[0]).toBe("ready");
    expect(mocks.makeMarker).toHaveBeenLastCalledWith([3.15, 101.7], expect.any(Object));
    result.rerender(result.view(3.16, 101.71));
    await act(async () => {});
    expect(mocks.map.flyTo).toHaveBeenLastCalledWith([3.16, 101.71], 15, expect.any(Object));
    expect(mocks.makeMap).toHaveBeenCalledTimes(1);
    vi.useFakeTimers();
    act(() => vi.advanceTimersByTime(10_001));
    expect(result.onStatus.mock.calls.at(-1)?.[0]).toBe("ready");
  });

  it("accepts a first tile arriving after coordinates change while still loading", async () => {
    const result = mountMap();
    await waitFor(() => expect(mocks.callbacks).toHaveLength(1));
    result.rerender(result.view(3.15, 101.7));
    await act(async () => {});
    act(() => mocks.callbacks[0]("ready"));
    expect(result.onStatus.mock.calls.at(-1)?.[0]).toBe("ready");
    expect(mocks.makeMarker).toHaveBeenLastCalledWith([3.15, 101.7], expect.any(Object));
  });

  it("rebuilds failed tiles on retry and ignores the previous map's late replies", async () => {
    const result = mountMap();
    await waitFor(() => expect(mocks.callbacks).toHaveLength(1));
    act(() => mocks.callbacks[0]("failed"));
    fireEvent.click(screen.getByRole("button", { name: "Retry map" }));
    await waitFor(() => expect(mocks.callbacks).toHaveLength(2));
    act(() => mocks.callbacks[0]("ready"));
    expect(result.onStatus.mock.calls.at(-1)?.[0]).toBe("loading");
    act(() => mocks.callbacks[1]("ready"));
    expect(result.onStatus.mock.calls.at(-1)?.[0]).toBe("ready");
    expect(mocks.makeMap).toHaveBeenCalledTimes(2);
    expect(mocks.map.remove).toHaveBeenCalledTimes(1);
  });

  it("removes the map when the venue is cleared and ignores late tile events", async () => {
    const result = mountMap();
    await waitFor(() => expect(mocks.callbacks).toHaveLength(1));
    result.rerender(result.view(null, null));
    act(() => mocks.callbacks[0]("ready"));
    expect(result.onStatus.mock.calls.at(-1)?.[0]).toBe("idle");
    expect(mocks.map.remove).toHaveBeenCalledTimes(1);
  });
});