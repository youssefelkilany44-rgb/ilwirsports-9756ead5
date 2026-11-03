import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QiblaCompass } from "@/components/deen/QiblaCompass";
import { LocaleStoreProvider } from "@/lib/i18n";

const coords = { lat: 3.139, lng: 101.6869 };
const renderCompass = () =>
  render(
    <LocaleStoreProvider initial="en">
      <QiblaCompass coords={coords} onRequestLocation={vi.fn()} />
    </LocaleStoreProvider>,
  );

describe("Qibla sensor lifecycle", () => {
  let original: PropertyDescriptor | undefined;
  beforeEach(() => {
    original = Object.getOwnPropertyDescriptor(window, "DeviceOrientationEvent");
  });
  afterEach(() => {
    cleanup();
    if (original) Object.defineProperty(window, "DeviceOrientationEvent", original);
    else delete (window as unknown as { DeviceOrientationEvent?: unknown }).DeviceOrientationEvent;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("stops listening when acquisition times out and offers a user-initiated retry", () => {
    vi.useFakeTimers();
    Object.defineProperty(window, "DeviceOrientationEvent", {
      configurable: true,
      value: class {},
    });
    renderCompass();
    const remove = vi.spyOn(window, "removeEventListener");
    fireEvent.click(screen.getByRole("button", { name: "Enable live compass" }));
    act(() => vi.advanceTimersByTime(2500));
    expect(screen.getByText(/showing the fixed bearing/i)).toBeTruthy();
    expect(remove).toHaveBeenCalledWith("deviceorientation", expect.any(Function), true);
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("does not attach a sensor after its permission request resolves following unmount", async () => {
    let resolvePermission!: (result: "granted") => void;
    const requestPermission = vi.fn(
      () =>
        new Promise<"granted">((resolve) => {
          resolvePermission = resolve;
        }),
    );
    Object.defineProperty(window, "DeviceOrientationEvent", {
      configurable: true,
      value: { requestPermission },
    });
    const view = renderCompass();
    const add = vi.spyOn(window, "addEventListener");
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Enable live compass" }));
    expect(requestPermission).toHaveBeenCalledOnce();
    view.unmount();
    await act(async () => {
      resolvePermission("granted");
      await Promise.resolve();
    });
    expect(
      add.mock.calls.some(
        ([name]) => name === "deviceorientation" || name === "deviceorientationabsolute",
      ),
    ).toBe(false);
  });
});
