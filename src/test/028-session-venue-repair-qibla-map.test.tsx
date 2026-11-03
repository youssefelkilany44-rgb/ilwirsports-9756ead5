import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QiblaCompass } from "@/components/deen/QiblaCompass";
import { VenueMeta } from "@/components/sessions/VenueMeta";
import { LocaleStoreProvider } from "@/lib/i18n";
import * as VenueMapModule from "@/components/sessions/VenueLiveMapCard";

const VenueMapPortal = (VenueMapModule as unknown as {
  VenueMapPortal?: ComponentType<{ children: ReactNode }>;
}).VenueMapPortal;

const ROOT = resolve(process.cwd());
const PREMIUM_MAP_SOURCE = readFileSync(
  resolve(ROOT, "src/components/sessions/PremiumSessionMap.tsx"),
  "utf8",
);
const VENUE_MAP_SOURCE = readFileSync(
  resolve(ROOT, "src/components/sessions/VenueLiveMapCard.tsx"),
  "utf8",
);

let orientationDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  orientationDescriptor = Object.getOwnPropertyDescriptor(window, "DeviceOrientationEvent");
});

afterEach(() => {
  cleanup();
  if (orientationDescriptor) {
    Object.defineProperty(window, "DeviceOrientationEvent", orientationDescriptor);
  } else {
    Reflect.deleteProperty(window, "DeviceOrientationEvent");
  }
  vi.restoreAllMocks();
});

describe("Qibla compass presentation and sensor lifecycle", () => {
  it("waits for an explicit gesture before asking iOS for orientation permission", async () => {
    const requestPermission = vi.fn(async () => "granted" as const);
    const DeviceOrientation = Object.assign(function DeviceOrientation() {}, { requestPermission });
    Object.defineProperty(window, "DeviceOrientationEvent", {
      configurable: true,
      value: DeviceOrientation,
    });

    render(
      <LocaleStoreProvider initial="en">
        <QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} />
      </LocaleStoreProvider>,
    );

    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Enable live compass"));
    await waitFor(() => expect(requestPermission).toHaveBeenCalledTimes(1));
  });

  it("keeps the north-up rose responsive and exposes its bearing to assistive technology", () => {
    render(
      <LocaleStoreProvider initial="en">
        <QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} />
      </LocaleStoreProvider>,
    );

    const dial = screen.getByTestId("qibla-dial");
    expect(dial.getAttribute("viewBox")).toBe("0 0 220 220");
    expect(dial.getAttribute("class")).toContain("max-w-full");
    expect(dial.getAttribute("aria-label")).toMatch(/Qibla.*\d+°/);
    expect(dial.textContent).toMatch(/N.*E.*S.*W/s);
  });

  it("removes orientation listeners and clears the acquisition timer on unmount", async () => {
    const requestPermission = vi.fn(async () => "granted" as const);
    const DeviceOrientation = Object.assign(function DeviceOrientation() {}, { requestPermission });
    Object.defineProperty(window, "DeviceOrientationEvent", {
      configurable: true,
      value: DeviceOrientation,
    });

    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const setTimeoutSpy = vi.spyOn(window, "setTimeout");
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
    const view = render(
      <LocaleStoreProvider initial="en">
        <QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} />
      </LocaleStoreProvider>,
    );

    fireEvent.click(screen.getByText("Enable live compass"));
    await waitFor(() => expect(requestPermission).toHaveBeenCalledTimes(1));

    const orientationCall = addSpy.mock.calls.find(([type]) => type === "deviceorientation");
    const timerIndex = setTimeoutSpy.mock.calls.findIndex(([, delay]) => delay === 2500);
    expect(orientationCall).toBeTruthy();
    expect(timerIndex).toBeGreaterThanOrEqual(0);

    const timerId = setTimeoutSpy.mock.results[timerIndex]?.value;
    view.unmount();

    expect(removeSpy).toHaveBeenCalledWith("deviceorientation", orientationCall?.[1], true);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(timerId);
  });
});

describe("venue map overlays", () => {
  it("does not turn missing venue signals into a factual New venue label", () => {
    render(
      <LocaleStoreProvider initial="en">
        <VenueMeta />
      </LocaleStoreProvider>,
    );

    expect(screen.queryByText("New venue")).toBeNull();
  });

  it("renders the venue detail dialog in the viewport layer outside map clipping", () => {
    expect(VenueMapPortal).toBeTypeOf("function");
    if (!VenueMapPortal) return;

    const { container } = render(
      <div className="overflow-hidden transform">
        <VenueMapPortal>
          <div role="dialog" aria-label="Venue details">
            Venue details
          </div>
        </VenueMapPortal>
      </div>,
    );

    const dialog = screen.getByRole("dialog", { name: "Venue details" });
    expect(dialog.parentElement).toBe(document.body);
    expect(container.contains(dialog)).toBe(false);
  });

  it("keeps Leaflet overlays above map panes, scroll-recoverable, and attributed", () => {
    expect(PREMIUM_MAP_SOURCE).toMatch(/psm-shell relative isolate overflow-hidden/);
    expect(PREMIUM_MAP_SOURCE).toContain('data-testid="psm-map-overlay-layer"');
    expect(PREMIUM_MAP_SOURCE).toContain("z-[1100]");
    expect(PREMIUM_MAP_SOURCE).toContain("max-h-[calc(100%-");
    expect(PREMIUM_MAP_SOURCE).toContain("© OpenStreetMap contributors");

    expect(VENUE_MAP_SOURCE).toContain("z-[1100]");
    expect(VENUE_MAP_SOURCE).toContain("max-h-[calc(100%-");
    expect(VENUE_MAP_SOURCE).toContain("https://www.openstreetmap.org/copyright");
    expect(VENUE_MAP_SOURCE).toContain("Open directions to");
  });
});
