// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WeatherCompanion } from "@/components/sessions/WeatherCompanion";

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

const air = {
  aqi: 34,
  usAqi: 125,
  band: "fair" as const,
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

describe("free session air-quality forecast", () => {
  it("keeps the basic AQI card visible when the Plus gate blocks hourly forecast", async () => {
    renderWeather();

    const source = await screen.findByTestId("aqi-source-freshness");
    expect(screen.getByRole("tablist", { name: "AQI scale" })).toBeTruthy();
    expect(source.textContent).toContain("EU AQI 34 · Fair");
    expect(source.textContent).toMatch(/Open-Meteo CAMS air-quality forecast.*Model forecast, not a local monitor/);
    expect(screen.queryByTestId("weather-hourly-forecast")).toBeNull();
  });

  it("uses the selected US scale and its distinct health category", async () => {
    renderWeather();
    await screen.findByTestId("aqi-source-freshness");

    fireEvent.click(screen.getByRole("tab", { name: "US" }));

    expect(screen.getByTestId("aqi-source-freshness").textContent).toContain("US AQI 125 · Unhealthy for sensitive groups");
  });

  it("shows unavailable for the selected scale when that model value is absent", async () => {
    mocks.fetchAir.mockResolvedValue({ ...air, usAqi: null, usBand: null });
    renderWeather();
    await screen.findByTestId("aqi-source-freshness");

    fireEvent.click(screen.getByRole("tab", { name: "US" }));

    const source = screen.getByTestId("aqi-source-freshness");
    expect(source.textContent).toContain("US AQI unavailable");
    expect(source.textContent).not.toContain("125");
    expect(screen.getByLabelText("US AQI unavailable")).toBeTruthy();
  });

  it("offers a retry when the AQI provider has no forecast", async () => {
    mocks.fetchAir.mockResolvedValueOnce(null).mockResolvedValueOnce(air);
    renderWeather();

    expect(await screen.findByText("Air-quality forecast unavailable for this time.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry AQI" }));

    await waitFor(() => expect(mocks.fetchAir).toHaveBeenCalledTimes(2));
    expect((await screen.findByTestId("aqi-source-freshness")).textContent).toContain("EU AQI 34 · Fair");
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
