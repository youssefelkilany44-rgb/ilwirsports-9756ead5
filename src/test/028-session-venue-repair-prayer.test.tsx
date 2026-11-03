import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";
import { PrayerContextPanel } from "@/components/sessions/PrayerContextPanel";
import { composeCanonicalTimings } from "@/lib/prayer-canonical.server";

const mocks = vi.hoisted(() => {
  const prayer = vi.fn();
  const mosque = vi.fn();
  return {
    prayer,
    mosque,
    track: vi.fn(),
    prayerFetch: (args: unknown) => prayer(args),
    mosqueFetch: (args: unknown) => mosque(args),
  };
});

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (serverFn: string) =>
    serverFn === "prayer" ? mocks.prayerFetch : mocks.mosqueFetch,
}));
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: "prayer" }));
vi.mock("@/lib/nearest-mosque.functions", () => ({ getNearestMosque: "mosque" }));
vi.mock("@/lib/prayer-times.functions", () => ({ getPrayerTimes: {} }));
vi.mock("@/lib/analytics", () => ({ track: mocks.track }));
vi.mock("@/components/sessions/NextPrayerLine", () => ({
  NextPrayerLine: () => null,
}));

const SESSION_ID = "33333333-3333-4333-8333-333333333333";
const FETCHED_AT = Date.parse("2026-11-03T10:30:00.000Z");
const OFFICIAL_CONTEXT = {
  prayer: "maghrib",
  label: "Maghrib",
  time: "18:11",
  before_kickoff: true,
  venue_name: "Kuala Lumpur Sports Centre",
  minutes_before_kickoff: null,
  matched_reminder_window: null,
  minutes_until_kickoff: null,
  tz: "Asia/Kuala_Lumpur",
  authority: { kind: "official", label: "JAKIM e-Solat", sublabel: "zone KUL" },
  estimated: false,
  zone_assignment: {
    method: "nearest-centroid",
    zone: { code: "KUL", name: "Kuala Lumpur" },
    state_guarded: true,
  },
  fetched_at: FETCHED_AT,
};

function renderPlayer(lat = 3.14, lng = 101.69) {
  return render(<PlayerPrayerCard sessionId={SESSION_ID} lat={lat} lng={lng} />);
}

beforeEach(() => {
  localStorage.clear();
  mocks.prayer.mockReset();
  mocks.mosque.mockReset();
  mocks.track.mockReset();
  mocks.prayer.mockResolvedValue(OFFICIAL_CONTEXT);
  mocks.mosque.mockResolvedValue({ found: false, reason: "not_found" });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("session prayer provenance and freshness", () => {
  it("separates the official timetable source from approximate JAKIM zone assignment", async () => {
    renderPlayer();

    await waitFor(() => expect(screen.getByTestId("prayer-source-attribution")).toBeTruthy());

    const source = screen.getByTestId("prayer-source-attribution").textContent ?? "";
    expect(source).toContain("JAKIM e-Solat");
    expect(source).toContain("zone KUL");
    expect(source).toMatch(/approximate.*zone assignment/i);
    expect(source).not.toMatch(/1.?5 minutes|one-minute accuracy/i);
  });

  it("shows the provider fetch time and identifies a last-good fallback as saved data", async () => {
    mocks.prayer.mockResolvedValueOnce(OFFICIAL_CONTEXT);
    renderPlayer();

    await waitFor(() => expect(screen.getByTestId("prayer-data-freshness")).toBeTruthy());
    const fresh = screen.getByTestId("prayer-data-freshness");
    expect(fresh.getAttribute("data-fetched-at")).toBe(String(FETCHED_AT));
    expect(fresh.getAttribute("data-cache-state")).toBe("fresh");

    cleanup();
    mocks.prayer.mockResolvedValueOnce({
      before_kickoff: false,
      reason: "unavailable",
      venue_name: "Kuala Lumpur Sports Centre",
    });
    renderPlayer();

    await waitFor(() => expect(screen.getByTestId("prayer-data-freshness")).toBeTruthy());
    const saved = screen.getByTestId("prayer-data-freshness");
    expect(saved.getAttribute("data-cache-state")).toBe("saved");
    expect(saved.getAttribute("data-fetched-at")).toBe(String(FETCHED_AT));
    expect(screen.getByRole("button", { name: /retry|refresh/i })).toBeTruthy();
  });

  it("does not reuse a session prayer result after the venue coordinates change", async () => {
    mocks.prayer.mockResolvedValueOnce(OFFICIAL_CONTEXT);
    renderPlayer(3.14, 101.69);
    await waitFor(() => expect(screen.getByText(/Maghrib at 6:11 PM/i)).toBeTruthy());

    cleanup();
    mocks.prayer.mockResolvedValueOnce({ before_kickoff: false, reason: "unavailable" });
    renderPlayer(3.2, 101.69);

    await waitFor(() => expect(screen.getByText(/Prayer times unavailable/i)).toBeTruthy());
    expect(screen.queryByText(/Maghrib at 6:11 PM/i)).toBeNull();
  });

  it("does not describe missing venue coordinates as a computed no-prayer result", async () => {
    mocks.prayer.mockResolvedValueOnce({ before_kickoff: false, reason: "no_coords" });
    render(<PlayerPrayerCard sessionId={SESSION_ID} lat={null} lng={null} />);

    await waitFor(() =>
      expect(screen.getByText(/venue coordinates.*can't determine prayer times/i)).toBeTruthy(),
    );
    expect(screen.queryByText(/No fard prayer falls near kickoff/i)).toBeNull();
  });

  it("does not request mosque data for a 0,0 placeholder location", async () => {
    renderPlayer(0, 0);
    await waitFor(() => expect(screen.getByText(/Prayer near kickoff/i)).toBeTruthy());

    expect(mocks.mosque).not.toHaveBeenCalled();
  });
});

describe("host prayer context recovery", () => {
  it("offers a safe retry after failure and then presents source and fetch time", async () => {
    mocks.prayer
      .mockRejectedValueOnce(new Error("private upstream response detail"))
      .mockResolvedValueOnce(OFFICIAL_CONTEXT);

    render(<PrayerContextPanel sessionId={SESSION_ID} />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());

    expect(screen.getByRole("alert").textContent).not.toContain("private upstream");
    const retry = screen.getByRole("button", { name: /retry/i });
    fireEvent.click(retry);

    await waitFor(() => expect(screen.getByTestId("prayer-context-source")).toBeTruthy());
    expect(screen.getByTestId("prayer-context-source").textContent).toContain("JAKIM e-Solat");
    expect(screen.getByTestId("prayer-context-source").textContent).toMatch(
      /approximate.*zone assignment/i,
    );
    expect(screen.getByTestId("prayer-context-freshness").getAttribute("data-fetched-at")).toBe(
      String(FETCHED_AT),
    );
  });
});

describe("canonical prayer source metadata", () => {
  it("keeps official JAKIM authority distinct from its approximate zone lookup", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "OK!",
        prayerTime: [
          {
            date: "03-Nov-2026",
            fajr: "5:45 AM",
            dhuhr: "1:02 PM",
            asr: "4:15 PM",
            maghrib: "7:02 PM",
            isha: "8:15 PM",
          },
        ],
      }),
    } as Response);

    const result = await composeCanonicalTimings({
      lat: 3.139,
      lng: 101.6869,
      at: "2026-11-03T10:30:00.000Z",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.authority.kind).toBe("official");
    expect(result.authority.kind === "official" && result.authority.label).toBe("JAKIM e-Solat");
    const provenance = (result as unknown as { zoneAssignment?: Record<string, unknown> })
      .zoneAssignment;
    expect(provenance).toMatchObject({
      method: "nearest-centroid",
      zone: { code: "KUL" },
    });
    expect(JSON.stringify(provenance)).not.toMatch(/minute|accuracy/i);
  });
});
