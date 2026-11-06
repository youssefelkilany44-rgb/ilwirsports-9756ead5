import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: () => vi.fn(async () => ({ sent: 0 })),
}));
vi.mock("@/lib/prayer-canonical", () => ({
  getCanonicalPrayerTimes: vi.fn(async () => {
    throw new Error("offline");
  }),
}));
vi.mock("@/lib/nearest-mosque.functions", () => ({
  listNearbyMosques: vi.fn(async () => ({ mosques: [] })),
}));
vi.mock("@/lib/leaflet-resize", () => ({
  attachResizeListeners: () => () => {},
  createInvalidator: () => () => {},
  installModalLock: () => () => {},
}));
vi.mock("@/lib/map/tile-provider", () => ({ createBaseLayer: () => ({ addTo: () => {} }) }));
vi.mock("leaflet", () => {
  const map = {
    setView() {
      return this;
    },
    on() {
      return this;
    },
    remove() {},
    flyTo() {},
  };
  return { default: { map: () => map, divIcon: () => ({}), marker: () => ({ addTo: () => {} }) } };
});

import { PremiumSessionMap } from "@/components/sessions/PremiumSessionMap";
import { listNearbyMosques } from "@/lib/nearest-mosque.functions";

describe("session map compass permission and cleanup", () => {
  let original: PropertyDescriptor | undefined;
  beforeEach(() => {
    original = Object.getOwnPropertyDescriptor(window, "DeviceOrientationEvent");
    vi.mocked(listNearbyMosques).mockReset().mockResolvedValue({
      mosques: [], attribution: "OpenStreetMap", cache_source: "overpass", overpass_latency_ms: null,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false })),
    );
  });
  afterEach(() => {
    cleanup();
    if (original) Object.defineProperty(window, "DeviceOrientationEvent", original);
    else delete (window as unknown as { DeviceOrientationEvent?: unknown }).DeviceOrientationEvent;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const mount = () =>
    render(<PremiumSessionMap sessionId="session" lat={3.139} lng={101.6869} title="Match" />);

  it("starts sensor listeners only on the explicit compass action (iOS gesture) and removes them on unmount", async () => {
    Object.defineProperty(window, "DeviceOrientationEvent", {
      configurable: true,
      value: class { static requestPermission = () => Promise.resolve("granted"); },
    });
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const view = mount();
    const count = () =>
      add.mock.calls.filter(
        ([name]) => name === "deviceorientation" || name === "deviceorientationabsolute",
      ).length;
    expect(count()).toBe(0);
    fireEvent.click(screen.getByTestId("lqc-cta"));
    await waitFor(() => expect(count()).toBeGreaterThan(0));
    view.unmount();
    expect(remove.mock.calls.some(([name]) => name === "deviceorientation")).toBe(true);
  });

  it("does not attach listeners when permission resolves after navigation away", async () => {
    let finish!: (result: "granted") => void;
    const requestPermission = vi.fn(
      () =>
        new Promise<"granted">((resolve) => {
          finish = resolve;
        }),
    );
    Object.defineProperty(window, "DeviceOrientationEvent", {
      configurable: true,
      value: { requestPermission },
    });
    const view = mount();
    const add = vi.spyOn(window, "addEventListener");
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("lqc-cta"));
    view.unmount();
    await act(async () => {
      finish("granted");
      await Promise.resolve();
    });
    expect(
      add.mock.calls.some(
        ([name]) => name === "deviceorientation" || name === "deviceorientationabsolute",
      ),
    ).toBe(false);
  });

  it("does not present a relative orientation as a compass heading", () => {
    Object.defineProperty(window, "DeviceOrientationEvent", {
      configurable: true,
      value: class {},
    });
    mount();
    fireEvent.click(screen.getByTestId("lqc-cta"));
    const relative = new Event("deviceorientation");
    Object.defineProperties(relative, { alpha: { value: 90 }, absolute: { value: false } });
    act(() => window.dispatchEvent(relative));
    expect(screen.queryByRole("img", { name: /live qibla bearing/i })).toBeNull();
    const absolute = new Event("deviceorientationabsolute");
    Object.defineProperties(absolute, { alpha: { value: 90 }, absolute: { value: true } });
    act(() => window.dispatchEvent(absolute));
    expect(
      screen.getByRole("img", { name: /live qibla bearing.*phone heading 270/i }),
    ).toBeTruthy();
  });

  it("does not fabricate clear zero-degree weather from a malformed provider response", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ current: {}, hourly: {} }),
    } as Response);
    mount();
    expect(await screen.findByText("Weather forecast unavailable")).toBeTruthy();
    expect(screen.queryByText("0°")).toBeNull();
    expect(screen.queryByText(/clear sky/i)).toBeNull();
  });

  it("does not present today's forecast as a far-future session forecast", async () => {
    const now = Math.floor(Date.now() / 1000);
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        current: {
          time: now,
          temperature_2m: 28,
          apparent_temperature: 30,
          relative_humidity_2m: 80,
          weather_code: 95,
          wind_speed_10m: 5,
          uv_index: 1,
        },
        hourly: {
          time: [now],
          precipitation_probability: [95],
          weather_code: [95],
          wind_speed_10m: [5],
          uv_index: [1],
          apparent_temperature: [30],
          relative_humidity_2m: [80],
        },
        daily: {},
      }),
    } as Response);
    const startAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    render(
      <PremiumSessionMap
        sessionId="future"
        lat={3.139}
        lng={101.6869}
        title="Match"
        startAt={startAt}
      />,
    );
    await waitFor(() => expect(screen.getByText("28°")).toBeTruthy());
    expect(screen.queryByText(/storm watch/i)).toBeNull();
  });

  it("does show the provider's storm forecast when it covers the session", async () => {
    const now = Math.floor(Date.now() / 1000);
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        current: {
          time: now,
          temperature_2m: 28,
          apparent_temperature: 30,
          relative_humidity_2m: 80,
          weather_code: 95,
          wind_speed_10m: 5,
          uv_index: 1,
        },
        hourly: {
          time: [now],
          precipitation_probability: [95],
          weather_code: [95],
          wind_speed_10m: [5],
          uv_index: [1],
          apparent_temperature: [30],
          relative_humidity_2m: [80],
        },
        daily: {},
      }),
    } as Response);
    render(
      <PremiumSessionMap
        sessionId="now"
        lat={3.139}
        lng={101.6869}
        title="Match"
        startAt={new Date(now * 1000).toISOString()}
      />,
    );
    expect(await screen.findByText(/storm watch/i)).toBeTruthy();
  });

  it("offers a retry after the weather request fails", async () => {
    mount();
    expect(await screen.findByText("Weather forecast unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /retry weather/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("reports an unavailable mosque directory without claiming no results, and retries", async () => {
    vi.mocked(listNearbyMosques)
      .mockResolvedValueOnce({
        mosques: [], reason: "unavailable", attribution: "OpenStreetMap",
        cache_source: "overpass", overpass_latency_ms: null,
      })
      .mockResolvedValueOnce({
        mosques: [], attribution: "OpenStreetMap", cache_source: "overpass", overpass_latency_ms: null,
      });
    mount();
    expect(await screen.findByText(/mosque directory isn't responding/i)).toBeTruthy();
    expect(screen.getByTestId("psm-mosque-google-fallback").getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.queryByText(/no nearby mosque markers found/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /retry mosque lookup/i }));
    await waitFor(() => expect(listNearbyMosques).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/no mosque markers available yet/i, { selector: "div" })).toBeTruthy();
    expect(screen.queryByText(/mosque directory isn't responding/i)).toBeNull();
  });
});
