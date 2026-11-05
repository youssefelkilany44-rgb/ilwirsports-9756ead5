// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DropPinPanel } from "@/components/sessions/DropPinPanel";
import { useGeoStore } from "@/lib/geo";

const mocks = vi.hoisted(() => ({
  addHost: vi.fn(),
  search: vi.fn(),
  track: vi.fn(),
  readyCalled: false,
  map: {
    getCenter: vi.fn(() => ({ lat: 3.139, lng: 101.6869 })),
    getZoom: vi.fn(() => 14),
    on: vi.fn(),
    setView: vi.fn(),
  },
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (serverFn: unknown) =>
    serverFn === "add-host-venue" ? mocks.addHost : mocks.search,
}));
vi.mock("@/lib/venues.functions", () => ({
  addHostVenueFn: "add-host-venue",
  searchVenuesFn: "search-venues",
}));
vi.mock("@/lib/analytics", () => ({ track: mocks.track }));
vi.mock("sonner", () => ({
  toast: { dismiss: vi.fn(), message: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock("@/components/sessions/VenueMapPicker", () => ({
  VenueMapPicker: ({ onReady }: { onReady?: (map: unknown) => void }) => {
    if (!mocks.readyCalled && onReady) {
      mocks.readyCalled = true;
      queueMicrotask(() => onReady(mocks.map));
    }
    return <div className="leaflet-container" data-testid="venue-map-picker" />;
  },
}));

const initialGeoState = {
  lat: null,
  lng: null,
  accuracy: null,
  status: "idle" as const,
  fromCache: false,
  confidence: "none" as const,
  lastUpdated: null,
  lastRequestedAt: null,
  ttffMs: null,
  area: null,
  areaStatus: "idle" as const,
};

function renderDropPin() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, refetchOnWindowFocus: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <DropPinPanel
        sportId="sport-1"
        sportSlug="football"
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

function installDeniedGeolocation() {
  const getCurrentPosition = vi.fn((_success: unknown, error?: (reason: GeolocationPositionError) => void) => {
    error?.({
      code: 1,
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
      message: "denied",
    } as GeolocationPositionError);
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition },
  });
  return getCurrentPosition;
}

beforeEach(() => {
  useGeoStore.setState(initialGeoState);
  mocks.addHost.mockReset();
  mocks.search.mockReset().mockResolvedValue({ venues: [] });
  mocks.track.mockReset();
  mocks.readyCalled = false;
  mocks.map.getCenter.mockClear();
  mocks.map.getZoom.mockClear();
  mocks.map.on.mockClear();
  mocks.map.setView.mockClear();
});

afterEach(() => {
  cleanup();
  // Navigator.geolocation is non-optional; delete through a mutable record.
  delete (navigator as unknown as Record<string, unknown>).geolocation;
});

describe("venue-map location permission prompt", () => {
  it("waits for one explicit action, explains denial, and lets the player retry", async () => {
    const getCurrentPosition = installDeniedGeolocation();
    renderDropPin();

    await screen.findByTestId("venue-map-picker");
    await screen.findByTestId("venue-pin-drop-here");
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(
      screen.getAllByRole("button", { name: /use my location|retry location|use my current location/i }),
    ).toHaveLength(1);

    fireEvent.click(screen.getByTestId("venue-pin-gps-chip"));
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId("venue-pin-gps-fallback")).textContent).toMatch(/denied/i);
    expect(screen.getByRole("button", { name: /retry location/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /retry location/i }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("venue-pin-gps-fallback").textContent).toMatch(/drop a pin manually/i);
  });
});
