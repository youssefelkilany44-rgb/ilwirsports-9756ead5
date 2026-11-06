// @vitest-environment happy-dom
/**
 * Session-upgrade Step 7 — the 56 px quick strip.
 *
 * It must stay quiet and honest: no prayer chip without a canonical prayer, no
 * Navigate chip without real coordinates, and no countdown for a finished
 * session.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: null as unknown,
  mosque: null as unknown,
  weather: null as unknown,
  air: null as unknown,
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: () =>
    vi.fn(async (args: { data?: { session_id?: string } }) =>
      args.data?.session_id ? mocks.context : mocks.mosque,
    ),
}));

vi.mock("@/lib/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/weather")>()),
  fetchVenueForecast: vi.fn(async () => mocks.weather),
  fetchVenueAirQuality: vi.fn(async () => mocks.air),
}));

import { SessionQuickStrip } from "@/components/sessions/SessionQuickStrip";
import { QUICK_STRIP_LINE, countdownLabel } from "@/lib/session-quick-strip";

const PRAYER_CONTEXT = {
  prayer: "Maghrib",
  label: "Maghrib",
  time: "19:24",
  before_kickoff: true,
  venue_name: "Padang",
  tz: "Asia/Kuala_Lumpur",
  access_verified: true,
};

function renderStrip(
  overrides: Partial<Parameters<typeof SessionQuickStrip>[0]> = {},
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, refetchOnWindowFocus: false } },
  }),
) {
  return render(
    <QueryClientProvider client={client}>
      <SessionQuickStrip
        sessionId="s1"
        startAt={new Date(Date.now() + 90 * 60_000).toISOString()}
        lat={3.139}
        lng={101.6869}
        venueName="Padang"
        viewerId="u1"
        venueType="outdoor"
        isPastSession={false}
        {...overrides}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.context = PRAYER_CONTEXT;
  mocks.mosque = { found: false, reason: "no_results" };
  mocks.weather = null;
  mocks.air = null;
});

afterEach(() => {
  cleanup();
});

describe("countdown wording", () => {
  it("rounds to a calm phrase instead of a ticking clock", () => {
    expect(countdownLabel(null)).toBeNull();
    expect(countdownLabel(Number.NaN)).toBeNull();
    expect(countdownLabel(0)).toBe("Starting now");
    expect(countdownLabel(-5)).toBe("Started");
    expect(countdownLabel(45)).toBe("in 45m");
    expect(countdownLabel(60)).toBe("in 60m");
    expect(countdownLabel(90)).toBe("in 1h 30m");
    expect(countdownLabel(120)).toBe("in 2h");
  });
});

describe("quick strip", () => {
  it("is a wrapping prayer-and-arrival panel (never horizontal-scroll-only) with prayer, countdown, Navigate and the line", async () => {
    renderStrip();

    const panel = screen.getByRole("group");
    // Owner report 2026-11-06: the old h-14 overflow-x-auto row clipped text at 375px.
    expect(panel.className).not.toContain("h-14");
    expect(panel.className).not.toContain("overflow-x-auto");

    const prayer = await screen.findByTestId("quick-strip-prayer");
    expect(prayer.textContent).toContain("Maghrib");

    expect(screen.getByTestId("quick-strip-countdown").textContent).toMatch(/in 1h/);
    expect(screen.getByTestId("quick-strip-navigate").getAttribute("href")).toMatch(/^https?:\/\//);
    expect(screen.getByText(QUICK_STRIP_LINE)).toBeTruthy();
  });

  it("omits the prayer chip when the canonical context is unavailable", async () => {
    mocks.context = { prayer: null, reason: "unavailable", access_verified: false };
    renderStrip();

    await screen.findByTestId("quick-strip-countdown");
    expect(screen.queryByTestId("quick-strip-prayer")).toBeNull();
    // The rest of the strip still works.
    expect(screen.getByTestId("quick-strip-navigate")).toBeTruthy();
  });

  it("omits Navigate without coordinates instead of inventing a destination", async () => {
    renderStrip({ lat: null, lng: null });
    await screen.findByTestId("quick-strip-prayer");

    expect(screen.queryByTestId("quick-strip-navigate")).toBeNull();
    expect(screen.getByTestId("quick-strip-countdown")).toBeTruthy();
  });

  it("drops the countdown for a finished session", async () => {
    renderStrip({ isPastSession: true });
    await screen.findByTestId("quick-strip-prayer");

    expect(screen.queryByTestId("quick-strip-countdown")).toBeNull();
  });

  it("renders nothing at all when it has no facts to show", () => {
    mocks.context = { prayer: null, reason: "unavailable", access_verified: false };
    renderStrip({ lat: null, lng: null, startAt: null });

    expect(screen.queryByRole("group")).toBeNull();
  });

  it("renders real kickoff weather, rain and one US AQI scale", async () => {
    mocks.weather = { tempC: 29.2, precipitationProb: 65, condition: "Showers" };
    mocks.air = { usAqi: 82, usBand: "fair" };
    renderStrip();

    expect((await screen.findByTestId("quick-strip-weather")).textContent).toContain("29°C");
    expect(screen.getByTestId("quick-strip-weather").textContent).toContain("Showers");
    expect(screen.getByTestId("quick-strip-rain").textContent).toBe("Rain 65%");
    expect(screen.getByTestId("quick-strip-aqi").textContent).toContain("US AQI 82 · Moderate");
  });

  it("shows verified nearest mosque with walking directions and an explicitly estimated time", async () => {
    mocks.mosque = {
      found: true,
      name: "Masjid Al-Ikhlas",
      distance_m: 600,
      lat: 3.14,
      lng: 101.69,
    };
    renderStrip();

    const mosque = await screen.findByTestId("quick-strip-mosque");
    expect(mosque.textContent).toContain("Masjid Al-Ikhlas");
    expect(mosque.textContent).toContain("≈8 min walk");
    expect(mosque.getAttribute("href")).toContain("travelmode=walking");
    expect(mosque.getAttribute("href")).toContain("3.14");
    expect(mosque.getAttribute("title")).toContain("straight-line");
  });

  it("does not reveal prayer or mosque data without access verification", async () => {
    mocks.context = { ...PRAYER_CONTEXT, access_verified: false };
    mocks.mosque = { found: true, name: "Private mosque", distance_m: 200, lat: 3.14, lng: 101.69 };
    renderStrip();

    await screen.findByTestId("quick-strip-countdown");
    expect(screen.queryByTestId("quick-strip-prayer")).toBeNull();
    expect(screen.queryByTestId("quick-strip-mosque")).toBeNull();
  });

  it("omits weather, AQI and directions when the venue coordinates are placeholders", async () => {
    mocks.weather = { tempC: 29.2, precipitationProb: 65, condition: "Showers" };
    mocks.air = { usAqi: 82 };
    renderStrip({ lat: 0, lng: 0 });

    await screen.findByTestId("quick-strip-prayer");
    expect(screen.queryByTestId("quick-strip-weather")).toBeNull();
    expect(screen.queryByTestId("quick-strip-rain")).toBeNull();
    expect(screen.queryByTestId("quick-strip-aqi")).toBeNull();
    expect(screen.queryByTestId("quick-strip-navigate")).toBeNull();
  });

  it("does not show outdoor weather for an indoor venue while still showing AQI", async () => {
    mocks.weather = { tempC: 29.2, precipitationProb: 65, condition: "Showers" };
    mocks.air = { usAqi: 34 };
    renderStrip({ venueType: "indoor" });

    expect((await screen.findByTestId("quick-strip-aqi")).textContent).toContain("US AQI 34");
    expect(screen.queryByTestId("quick-strip-weather")).toBeNull();
    expect(screen.queryByTestId("quick-strip-rain")).toBeNull();
  });

  it("does not leak cached outdoor forecasts into an indoor session", async () => {
    const startAt = new Date(Date.now() + 90 * 60_000).toISOString();
    const client = new QueryClient();
    client.setQueryData(["venue-weather", "3.14", "101.69", startAt.slice(0, 13)], {
      tempC: 32,
      precipitationProb: 80,
      condition: "Showers",
    });
    renderStrip({ startAt, venueType: "indoor" }, client);

    await screen.findByTestId("quick-strip-prayer");
    expect(screen.queryByTestId("quick-strip-weather")).toBeNull();
    expect(screen.queryByTestId("quick-strip-rain")).toBeNull();
  });
});
