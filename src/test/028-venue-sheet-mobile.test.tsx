// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VenueLiveMapCard } from "@/components/sessions/VenueLiveMapCard";
import { PremiumSheet } from "@/components/ui/ilwir/PremiumSheet";

const mocks = vi.hoisted(() => ({
  fetchStats: vi.fn(async () => ({
    activePlayersNearby: 3,
    sessionsThisMonth: 4,
    upcomingSessions: 2,
    peakHourLabel: null,
    topSportName: null,
    prayerFriendly: false,
  })),
  fetchAmenities: vi.fn(async () => ({
    nearestMosqueMeters: null,
    nearestMosqueLat: null,
    nearestMosqueLng: null,
    parkingNearby: null,
    parkingMeters: null,
  })),
  map: {
    setView: vi.fn(),
    flyTo: vi.fn(),
    invalidateSize: vi.fn(),
    remove: vi.fn(),
  },
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (serverFn: unknown) => serverFn,
}));
vi.mock("@/lib/venue-stats.functions", () => ({ getVenueLiveStatsFn: mocks.fetchStats }));
vi.mock("@/lib/venue-amenities.functions", () => ({ getVenueAmenitiesFn: mocks.fetchAmenities }));
vi.mock("@/lib/map-directions.functions", () => ({ getMapDirections: vi.fn() }));
vi.mock("leaflet", () => ({
  default: {
    map: vi.fn(() => mocks.map),
    control: { zoom: vi.fn(() => ({ addTo: vi.fn() })) },
  },
}));
vi.mock("leaflet/dist/leaflet.css", () => ({}));
vi.mock("@/lib/leaflet-resize", () => ({
  attachResizeListeners: vi.fn(() => vi.fn()),
  createInvalidator: vi.fn(() => vi.fn()),
}));
vi.mock("@/lib/map/tile-provider", () => ({
  createBaseLayer: vi.fn(() => ({ addTo: vi.fn() })),
}));
vi.mock("@/lib/map/route-layer", () => ({
  routePolyline: vi.fn(() => ({ isRealRoute: false, style: {} })),
}));

const fixtureVenue = {
  venueName: "Venue fixture",
  venueCity: "Kuala Lumpur",
  venueAddress: "Venue fixture address",
  lat: 3.139,
  lng: 101.6869,
  sportId: "futsal",
  userLat: null,
  userLng: null,
  barakahMode: false,
};

function renderMapInsideManageSheet(onParentClose: () => void = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });

  return render(
    <QueryClientProvider client={client}>
      <PremiumSheet open onClose={onParentClose} title="Manage session">
        <div data-testid="manage-session-sheet-content">
          <VenueLiveMapCard {...fixtureVenue} />
        </div>
      </PremiumSheet>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.fetchStats.mockClear();
  mocks.fetchAmenities.mockClear();
  mocks.map.setView.mockClear();
  mocks.map.flyTo.mockClear();
  mocks.map.remove.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("venue details sheet in the Manage Session surface", () => {
  it("portals the accessible dialog above the transformed sheet", async () => {
    const { container } = renderMapInsideManageSheet();
    const mapTrigger = screen.getByRole("button", {
      name: "Focus Venue fixture on map and open details",
    });
    fireEvent.click(mapTrigger);

    const dialog = await screen.findByRole("dialog", { name: "Venue fixture details" });
    expect(document.body.contains(dialog)).toBe(true);
    expect(container.contains(dialog)).toBe(false);
    expect(screen.getByTestId("manage-session-sheet-content").contains(dialog)).toBe(false);
  });

  it("closes on Escape and returns focus to its map trigger", async () => {
    const user = userEvent.setup();
    const onParentClose = vi.fn();
    renderMapInsideManageSheet(onParentClose);
    const mapTrigger = screen.getByRole("button", {
      name: "Focus Venue fixture on map and open details",
    });
    mapTrigger.focus();
    await user.click(mapTrigger);

    const dialog = await screen.findByRole("dialog", { name: "Venue fixture details" });
    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Venue fixture details" })).toBeNull(),
    );
    expect(onParentClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(mapTrigger);
  });

  it("keeps linked OSM attribution, directions, and a safe-area scroll region", async () => {
    const user = userEvent.setup();
    renderMapInsideManageSheet();

    expect(
      screen
        .getByRole("link", { name: "© OpenStreetMap contributors" })
        .getAttribute("href"),
    ).toBe("https://www.openstreetmap.org/copyright");
    expect(
      screen
        .getByRole("link", { name: /Open directions to Venue fixture in Google Maps/ })
        .getAttribute("target"),
    ).toBe("_blank");

    await user.click(
      screen.getByRole("button", { name: "Focus Venue fixture on map and open details" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Venue fixture details" });
    expect(dialog.className).toContain("max-h-[calc(100dvh-env(safe-area-inset-top)");
    expect(dialog.className).toContain("overflow-y-auto");
    expect(dialog.className).toContain("env(safe-area-inset-bottom)");
  });
});
