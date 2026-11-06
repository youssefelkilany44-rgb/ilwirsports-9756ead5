// @vitest-environment happy-dom
/**
 * Session-upgrade Step 4 — the weather card states facts in words.
 *
 * A rain probability and a UV index are not measurements a player can act on
 * at a glance, so the card shows bands. The five facts must stay exactly five,
 * and the condition glyph must be static (it carries meaning, so it cannot
 * depend on animation).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WeatherCompanion } from "@/components/sessions/WeatherCompanion";
import { rainWord, uvWord } from "@/lib/weather";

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
  hourlyForecast: [],
};

const air = {
  usAqi: 42,
  usBand: "good" as const,
  forecastFor: "2026-11-05T13:00:00.000Z",
  timezone: "Asia/Kuala_Lumpur",
  fetchedAt: Date.parse("2026-11-05T12:00:00.000Z"),
};

function renderWeather(venueType: "indoor" | "outdoor" = "outdoor") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, refetchOnWindowFocus: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <WeatherCompanion
        venueType={venueType}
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

describe("rain chance as a word", () => {
  it("uses the same band boundaries as the card tone", () => {
    expect(rainWord(null)).toBe("—");
    expect(rainWord(0)).toBe("Unlikely");
    expect(rainWord(29)).toBe("Unlikely");
    expect(rainWord(30)).toBe("Slight");
    expect(rainWord(54)).toBe("Slight");
    expect(rainWord(55)).toBe("Likely");
    expect(rainWord(79)).toBe("Likely");
    expect(rainWord(80)).toBe("Very likely");
    expect(rainWord(100)).toBe("Very likely");
  });
});

describe("UV index as a word", () => {
  it("follows the WHO exposure categories", () => {
    expect(uvWord(null)).toBe("—");
    expect(uvWord(0)).toBe("Low");
    expect(uvWord(2.9)).toBe("Low");
    expect(uvWord(3)).toBe("Moderate");
    expect(uvWord(5.9)).toBe("Moderate");
    expect(uvWord(6)).toBe("High");
    expect(uvWord(7.9)).toBe("High");
    expect(uvWord(8)).toBe("Very high");
    expect(uvWord(10.9)).toBe("Very high");
    expect(uvWord(11)).toBe("Extreme");
  });
});

describe("kickoff forecast card", () => {
  it("shows exactly five facts with a readable rain percentage and word, without raw UV index", async () => {
    renderWeather();

    const facts = await screen.findByTestId("weather-facts");
    expect(facts.children).toHaveLength(5);

    // A forecast probability needs its percentage AND human wording for decisions.
    expect(facts.textContent).toContain("20% · Unlikely");
    expect(facts.textContent).toContain("Moderate");
    expect(facts.textContent).not.toMatch(/\bUV\b\s*4\b/);
  });

  it("shows measured arrival rain probability for indoor play without claiming indoor air quality", async () => {
    renderWeather("indoor");
    const guidance = await screen.findByTestId("indoor-arrival-weather");
    await waitFor(() => expect(guidance.textContent).toContain("20%"));
    expect(guidance.textContent).toContain("Indoor air is not measured here");
    expect(screen.getByText("Outdoor air on journey")).toBeInTheDocument();
  });

  it("labels the condition with a static glyph", async () => {
    renderWeather();

    const condition = await screen.findByTestId("weather-condition");
    expect(condition.textContent).toContain("Partly cloudy");
    const glyph = condition.querySelector("svg");
    expect(glyph).toBeTruthy();
    // Static: no animation class may sit on the glyph itself.
    expect(glyph?.getAttribute("class") ?? "").not.toMatch(/animate-/);
  });
});
