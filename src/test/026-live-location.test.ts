/**
 * Spec 026 T024 — the live location dot is a client-only convenience.
 *
 * The hook owns `watchPosition` and its cleanup, reports an honest state
 * (`idle | prompt | granted | denied | unavailable`) so the map can offer
 * "Enable location" instead of pretending to know where the player is, and
 * never sends a coordinate anywhere.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLiveLocation } from "@/lib/map/use-live-location";

type Watcher = {
  success: (pos: any) => void;
  error: (err: any) => void;
  options: PositionOptions | undefined;
};

function installGeolocation() {
  const watchers = new Map<number, Watcher>();
  let nextId = 1;
  const clearWatch = vi.fn((id: number) => {
    watchers.delete(id);
  });
  const watchPosition = vi.fn((success: any, error: any, options?: PositionOptions) => {
    const id = nextId++;
    watchers.set(id, { success, error, options });
    return id;
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition, clearWatch, getCurrentPosition: vi.fn() },
  });
  return { watchers, watchPosition, clearWatch };
}

function removeGeolocation() {
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
}

const fix = (lat: number, lng: number, accuracy: number) => ({
  coords: { latitude: lat, longitude: lng, accuracy },
  timestamp: Date.now(),
});

afterEach(() => {
  removeGeolocation();
  vi.restoreAllMocks();
});

describe("026 T024 useLiveLocation", () => {
  it("starts idle and only watches once the player asks", () => {
    const geo = installGeolocation();
    const { result } = renderHook(() => useLiveLocation());

    expect(result.current.state).toBe("idle");
    expect(result.current.coords).toBeNull();
    expect(geo.watchPosition).not.toHaveBeenCalled();

    act(() => result.current.request());
    expect(result.current.state).toBe("prompt");
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
    // High accuracy is the point of a "you are here" dot.
    expect(geo.watchPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true });
  });

  it("becomes granted with coordinates and accuracy on the first fix", () => {
    const geo = installGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.request());

    const watcher = [...geo.watchers.values()][0];
    act(() => watcher.success(fix(3.139, 101.6869, 12)));

    expect(result.current.state).toBe("granted");
    expect(result.current.coords).toEqual({ lat: 3.139, lng: 101.6869 });
    expect(result.current.accuracyM).toBe(12);
  });

  it("tracks a moving fix and ignores a malformed one", () => {
    const geo = installGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.request());
    const watcher = [...geo.watchers.values()][0];

    act(() => watcher.success(fix(3.1, 101.6, 20)));
    act(() => watcher.success(fix(3.2, 101.7, 8)));
    expect(result.current.coords).toEqual({ lat: 3.2, lng: 101.7 });
    expect(result.current.accuracyM).toBe(8);

    act(() => watcher.success({ coords: { latitude: Number.NaN, longitude: 101.7, accuracy: 5 } }));
    expect(result.current.coords).toEqual({ lat: 3.2, lng: 101.7 });
  });

  it("reports denied for a permission refusal and unavailable for a broken provider", () => {
    const geo = installGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.request());
    const watcher = [...geo.watchers.values()][0];

    act(() => watcher.error({ code: 1, PERMISSION_DENIED: 1, message: "User denied Geolocation" }));
    expect(result.current.state).toBe("denied");
    expect(result.current.coords).toBeNull();

    act(() => result.current.request());
    const second = [...geo.watchers.values()].at(-1)!;
    act(() => second.error({ code: 2, POSITION_UNAVAILABLE: 2, message: "unavailable" }));
    expect(result.current.state).toBe("unavailable");
  });

  it("stops watching on unmount", () => {
    const geo = installGeolocation();
    const { result, unmount } = renderHook(() => useLiveLocation());
    act(() => result.current.request());
    const id = geo.watchPosition.mock.results[0].value as number;

    unmount();
    expect(geo.clearWatch).toHaveBeenCalledWith(id);
  });

  it("is unavailable without a geolocation provider, and request is a no-op", () => {
    removeGeolocation();
    const { result } = renderHook(() => useLiveLocation());
    expect(result.current.state).toBe("unavailable");
    expect(() => act(() => result.current.request())).not.toThrow();
    expect(result.current.state).toBe("unavailable");
  });
});
