// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WeatherCompanion } from "@/components/sessions/WeatherCompanion";
import { aqiLabel, aqiRingFraction } from "@/lib/weather";

const mocks = vi.hoisted(() => ({
  fetchForecast: vi.fn(),
  fetchAir: vi.fn(),
}));

vi.mock("@/components/feature/PerkGate", () => ({ PerkGate: () => null }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ locale: "en" }) }));
vi.mock("@/lib/weather", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/weather")>();
  return {
    ...actual,
    fetchVenueForecast: mocks.fetchForecast,
    fetchVenueAirQuality: mocks.fetchAir,
  };
});

const forecast = {
  tempC: 28,
  precipitationProb: 20,
  windKph: 10,
  uvIndex: 4,
  condition: "Partly cloudy",
  weatherCode: 2,
  tone: "ideal" as const,
  forecastFor: "2026-11-05T13:00:00.000Z",
  timezone: "Asia/Kuala_Lumpur",
  fetchedAt: Date.parse("2026-11-05T12:00:00.000Z"),
  hourlyForecast: [{ at: "2026-11-05T14:00:00.000Z", tempC: 28, precipitationProb: 10 }],
};

// Step 5: the payload carries US AQI only — there is no European value any more.
const air = {
  usAqi: 125,
  usBand: "moderate" as const,
  forecastFor: "2026-11-05T13:00:00.000Z",
  timezone: "Asia/Kuala_Lumpur",
  fetchedAt: Date.parse("2026-11-05T12:00:00.000Z"),
};

function renderWeather() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, refetchOnWindowFocus: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <WeatherCompanion
        venueType="outdoor"
        lat={3.139}
        lng={101.6869}
        startAt="2026-11-05T13:00:00.000Z"
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.fetchForecast.mockReset().mockResolvedValue(forecast);
  mocks.fetchAir.mockReset().mockResolvedValue(air);
});

afterEach(() => {
  cleanup();
});

describe("air quality on one scale", () => {
  it("reports US AQI and offers no EU/US scale toggle", async () => {
    renderWeather();

    const source = await screen.findByTestId("aqi-source-freshness");
    expect(source.textContent).toContain("US AQI 125 · Unhealthy for sensitive groups");
    expect(source.textContent).toMatch(/Open-Meteo CAMS air-quality forecast.*Model forecast, not a local monitor/);

    // The removed toggle must not come back in any form.
    expect(screen.queryByRole("tablist", { name: "AQI scale" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "EU" })).toBeNull();
    expect(screen.queryByText(/EU AQI/)).toBeNull();
  });

  it("draws the breathing ring with an accessible US AQI label", async () => {
    renderWeather();
    await screen.findByTestId("aqi-source-freshness");

    expect(screen.getAllByLabelText("US AQI 125: Unhealthy for sensitive groups").length).toBeGreaterThan(0);
  });

  it("shows unavailable instead of falling back to another scale", async () => {
    mocks.fetchAir.mockResolvedValue({ ...air, usAqi: null, usBand: null });
    renderWeather();
    await screen.findByTestId("aqi-source-freshness");

    const source = screen.getByTestId("aqi-source-freshness");
    expect(source.textContent).toContain("US AQI unavailable");
    expect(source.textContent).not.toContain("125");
    expect(screen.getAllByLabelText("US AQI unavailable").length).toBeGreaterThan(0);
  });

  it("offers a retry when the AQI provider has no forecast", async () => {
    mocks.fetchAir.mockResolvedValueOnce(null).mockResolvedValueOnce(air);
    renderWeather();

    expect(await screen.findByText("Air-quality forecast unavailable for this time.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry AQI" }));

    await waitFor(() => expect(mocks.fetchAir).toHaveBeenCalledTimes(2));
    expect((await screen.findByTestId("aqi-source-freshness")).textContent).toContain(
      "US AQI 125 · Unhealthy for sensitive groups",
    );
  });

  it("keeps forecast and retrieval times truthful when the provider timezone is invalid", async () => {
    mocks.fetchAir.mockResolvedValue({ ...air, timezone: "Mars/Phobos" });
    renderWeather();

    const source = await screen.findByTestId("aqi-source-freshness");
    expect(source.textContent).toContain("2026-11-05T13:00:00.000Z");
    expect(source.textContent).toContain("2026-11-05T12:00:00.000Z");
    expect(source.textContent).toContain("Model forecast, not a local monitor.");
  });

  it("states that missing post-kickoff hours are unavailable instead of filling them", async () => {
    mocks.fetchForecast.mockResolvedValue({ ...forecast, hourlyForecast: [] });
    renderWeather();

    const unavailable = await screen.findByTestId("weather-hourly-unavailable");
    expect(unavailable.textContent).toMatch(/unavailable/i);
    expect(screen.queryByTestId("weather-hourly-forecast")).toBeNull();
  });
});

describe("US AQI label mapping", () => {
  it("maps every EPA category from the value alone", () => {
    expect(aqiLabel(0)).toBe("Good");
    expect(aqiLabel(50)).toBe("Good");
    expect(aqiLabel(51)).toBe("Moderate");
    expect(aqiLabel(100)).toBe("Moderate");
    expect(aqiLabel(101)).toBe("Unhealthy for sensitive groups");
    expect(aqiLabel(150)).toBe("Unhealthy for sensitive groups");
    expect(aqiLabel(151)).toBe("Unhealthy");
    expect(aqiLabel(200)).toBe("Unhealthy");
    expect(aqiLabel(201)).toBe("Very unhealthy");
    expect(aqiLabel(300)).toBe("Very unhealthy");
    expect(aqiLabel(301)).toBe("Hazardous");
    expect(aqiLabel(null)).toBe("Unavailable");
  });

  it("fills the ring across the 0–300 span and clamps beyond it", () => {
    expect(aqiRingFraction(null)).toBe(0);
    expect(aqiRingFraction(0)).toBe(0);
    expect(aqiRingFraction(150)).toBeCloseTo(0.5);
    expect(aqiRingFraction(300)).toBe(1);
    expect(aqiRingFraction(480)).toBe(1);
  });
});
