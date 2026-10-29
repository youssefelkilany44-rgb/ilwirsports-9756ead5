/**
 * QiblaCompass — behavioural coverage for the Deen-tab compass (F2).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QiblaCompass } from "@/components/deen/QiblaCompass";
import { LocaleStoreProvider } from "@/lib/i18n";
import { formatQiblaDeg, qiblaBearingDeg } from "@/lib/qibla";

afterEach(() => cleanup());

describe("QiblaCompass", () => {
  it("prompts for location when coords are missing", () => {
    const onReq = vi.fn();
    render(<LocaleStoreProvider initial="en"><QiblaCompass coords={null} onRequestLocation={onReq} /></LocaleStoreProvider>);
    expect(screen.getByText("Set your location to find the Qibla.")).toBeTruthy();
    expect(screen.queryByTestId("qibla-compass")).toBeNull();
    fireEvent.click(screen.getByText("Use my location"));
    expect(onReq).toHaveBeenCalledTimes(1);
  });

  it("treats the 0,0 ocean default as no location", () => {
    render(<LocaleStoreProvider initial="en"><QiblaCompass coords={{ lat: 0, lng: 0 }} onRequestLocation={vi.fn()} /></LocaleStoreProvider>);
    expect(screen.queryByTestId("qibla-compass")).toBeNull();
    expect(screen.getByText("Set your location to find the Qibla.")).toBeTruthy();
  });

  it("renders the compass and a whole-degree bearing for real coords (KL)", () => {
    render(<LocaleStoreProvider initial="en"><QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} /></LocaleStoreProvider>);
    expect(screen.getByTestId("qibla-compass")).toBeTruthy();
    const expected = formatQiblaDeg(qiblaBearingDeg(3.139, 101.6869));
    const bearingEl = screen.getByTestId("qibla-bearing");
    expect(bearingEl.textContent).toBe(expected);
    // No false precision — displayed text has no decimal point.
    expect(bearingEl.textContent).not.toMatch(/\./);
  });

  it("defaults to the honest static 'bearing from north' label, not a fake live compass", () => {
    render(<LocaleStoreProvider initial="en"><QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} /></LocaleStoreProvider>);
    expect(screen.getByText("Bearing from north")).toBeTruthy();
    // Enable-compass affordance is offered.
    expect(screen.getByText("Enable live compass")).toBeTruthy();
  });

  it("reports 'unavailable' honestly when DeviceOrientationEvent is absent", () => {
    const saved = (window as any).DeviceOrientationEvent;
    delete (window as any).DeviceOrientationEvent;
    try {
      render(<LocaleStoreProvider initial="en"><QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} /></LocaleStoreProvider>);
      fireEvent.click(screen.getByText("Enable live compass"));
      expect(
        screen.getByText("Live compass isn't available here — showing the fixed bearing."),
      ).toBeTruthy();
    } finally {
      if (saved !== undefined) (window as any).DeviceOrientationEvent = saved;
    }
  });

  it("moves to an acquiring/guidance state (not back to the button) once enabled", () => {
    const saved = (window as any).DeviceOrientationEvent;
    // No requestPermission (non-iOS): enabling attaches listeners and waits.
    (window as any).DeviceOrientationEvent = class {};
    try {
      render(<LocaleStoreProvider initial="en"><QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} /></LocaleStoreProvider>);
      fireEvent.click(screen.getByText("Enable live compass"));
      expect(screen.queryByText("Enable live compass")).toBeNull();
      expect(screen.getByText("Point the top of your phone toward the marker.")).toBeTruthy();
    } finally {
      if (saved === undefined) delete (window as any).DeviceOrientationEvent;
      else (window as any).DeviceOrientationEvent = saved;
    }
  });

  it("always shows the on-device privacy note", () => {
    render(<LocaleStoreProvider initial="en"><QiblaCompass coords={{ lat: 51.5074, lng: -0.1278 }} onRequestLocation={vi.fn()} /></LocaleStoreProvider>);
    expect(
      screen.getByText(
        "Your location stays on your device — used only to compute the direction.",
      ),
    ).toBeTruthy();
  });
});
