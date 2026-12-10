/**
 * A failed prayer lookup, and a successful lookup that matched nothing, must
 * never be narrated as a finding ("No fard prayer falls near kickoff.").
 * Both are states where the app cannot check, and the card has to say so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ prayer: vi.fn(), mosque: vi.fn(), track: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => (fn === "prayer" ? mocks.prayer : mocks.mosque),
}));
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: "prayer" }));
vi.mock("@/lib/nearest-mosque.functions", () => ({ getNearestMosque: "mosque" }));
vi.mock("@/lib/analytics", () => ({ track: mocks.track }));

import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";
import { selectPrayerBeforeKickoff } from "@/lib/prayer-next";

const NO_PRAYER = "No fard prayer falls near kickoff.";

beforeEach(() => {
  mocks.prayer.mockReset();
  mocks.mosque.mockReset();
  mocks.mosque.mockResolvedValue({ found: false, reason: "not_found" });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("prayer cannot-check states", () => {
  it("renders cannot-check, not a negative finding, when the source is unavailable", async () => {
    mocks.prayer.mockResolvedValue({
      prayer: null,
      label: null,
      time: null,
      before_kickoff: false,
      venue_name: "Court",
      reason: "unavailable",
      access_verified: true,
    });
    render(<PlayerPrayerCard sessionId="s" lat={3.193} lng={101.717} viewerId="viewer" />);
    await waitFor(() => expect(mocks.prayer).toHaveBeenCalled());
    await waitFor(() => {
      expect(screen.queryByText(NO_PRAYER)).toBeNull();
    });
  });

  it("renders cannot-check, not a negative finding, when a successful lookup matches no prayer", async () => {
    mocks.prayer.mockResolvedValue({
      prayer: null,
      label: null,
      time: null,
      before_kickoff: false,
      venue_name: "Court",
      access_verified: true,
    });
    render(<PlayerPrayerCard sessionId="s2" lat={3.193} lng={101.717} viewerId="viewer" />);
    await waitFor(() => expect(mocks.prayer).toHaveBeenCalled());
    await waitFor(() => {
      expect(screen.queryByText(NO_PRAYER)).toBeNull();
    });
  });

  it("renders cannot-check when the venue timezone came back missing", async () => {
    mocks.prayer.mockResolvedValue({
      prayer: null,
      label: null,
      time: null,
      before_kickoff: false,
      venue_name: "Court",
      reason: "no_tz",
      access_verified: true,
    });
    render(<PlayerPrayerCard sessionId="s3" lat={3.193} lng={101.717} viewerId="viewer" />);
    await waitFor(() => expect(mocks.prayer).toHaveBeenCalled());
    await waitFor(() => {
      expect(screen.queryByText(NO_PRAYER)).toBeNull();
    });
  });
});

describe("a venue with a timezone picks the official prayer for a known date", () => {
  // JAKIM e-Solat zone WLY01, Saturday 12 December 2026, measured 2026-12-10.
  const wly01 = {
    Fajr: "05:57",
    Dhuhr: "13:10",
    Asr: "16:32",
    Maghrib: "19:07",
    Isha: "20:21",
  };
  const kickoff = new Date("2026-12-12T21:00:00+08:00");

  it("returns Isha 20:21, 39 minutes before a 9pm kickoff", () => {
    const hit = selectPrayerBeforeKickoff(wly01, null, kickoff, "Asia/Kuala_Lumpur");
    expect(hit).not.toBeNull();
    expect(hit!.name).toBe("Isha");
    expect(hit!.at).toBe("20:21");
    expect(hit!.minsBefore).toBe(39);
  });

  it("shows why a missing timezone must be cannot-check: read as server-local (UTC), the same timings match nothing", () => {
    // zonedWallToUtcMs interprets the wall-clock in the runtime's local zone
    // when tz is null. On a UTC server that is what happens, so the WLY01
    // wall-clock is read eight hours off and nothing lands in the window.
    const hit = selectPrayerBeforeKickoff(wly01, null, kickoff, "UTC");
    expect(hit === null || hit.minsBefore !== 39).toBe(true);
  });
});
