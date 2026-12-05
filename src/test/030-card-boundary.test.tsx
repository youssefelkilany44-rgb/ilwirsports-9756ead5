// @vitest-environment happy-dom
/**
 * Session-upgrade Step 6 — one card's render failure must not blank the others.
 *
 * Before this, a throw inside the weather card took the prayer card, the prayer
 * windows and the venue map down with it, because they all shared one subtree.
 */
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn() }));

// One card throws at render time; every other card must survive.
vi.mock("@/components/sessions/WeatherCompanion", () => ({
  WeatherCompanion: () => {
    throw new Error("weather render exploded");
  },
}));
vi.mock("@/components/sessions/PrayerAwareCallout", () => ({
  PrayerAwareCallout: () => <div>prayer-host</div>,
}));
vi.mock("@/components/sessions/PlayerPrayerCard", () => ({
  PlayerPrayerCard: () => <div>prayer-player</div>,
}));
vi.mock("@/components/sessions/SessionPrayerWindowPills", () => ({
  SessionPrayerWindowPills: () => <div>prayer-windows</div>,
}));
vi.mock("@/components/sessions/PremiumSessionMap", () => ({
  PremiumSessionMap: () => <div>venue-map</div>,
}));
vi.mock("@/components/sessions/DeferredMapMount", () => ({
  DeferredMapMount: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { VenuePrayerSurface } from "@/components/sessions/VenuePrayerSurface";

function renderSurface() {
  return render(
    <VenuePrayerSurface
      sessionId="s1"
      viewerId="u1"
      lat={3.139}
      lng={101.6869}
      startAt="2026-11-06T13:00:00.000Z"
      endAt="2026-11-06T15:00:00.000Z"
      venueType="outdoor"
      title="Friday football"
      venueName="Padang"
      venueAddress="KL"
      sport="football"
      playFormat="7v7"
      joinedCount={10}
      capacity={14}
      isHost={false}
      isJoinedPlayer
      isPastSession={false}
      joinsLocked={false}
    />,
  );
}

afterEach(() => {
  cleanup();
});

describe("per-card error boundary", () => {
  it("contains a weather crash and keeps the other cards mounted", () => {
    renderSurface();

    // The failing card shows a compact, recoverable message.
    expect(screen.getByText("Weather could not be displayed.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();

    // Everything else is still on screen.
    expect(screen.getByText("prayer-player")).toBeTruthy();
    expect(screen.getByText("prayer-windows")).toBeTruthy();
    expect(screen.getByText("venue-map")).toBeTruthy();
  });

  it("wraps every card in its own boundary", () => {
    const source = readFileSync(
      "src/components/sessions/VenuePrayerSurface.tsx",
      "utf8",
    );
    // One boundary per card, each with a distinct label.
    expect(source).toContain('sd.vps.fail.weather');
    expect(source).toContain('sd.vps.fail.prayerTimes');
    expect(source).toContain('sd.vps.fail.prayerReminder');
    expect(source).toContain('sd.vps.fail.prayerWindows');
    expect(source).toContain('sd.vps.fail.venueMap');
    expect(source.match(/<QueryErrorBoundary/g)?.length).toBe(5);
  });
});

describe("cache TTLs match the design table", () => {
  it("holds weather for 15 minutes and air quality for 30", () => {
    const source = readFileSync(
      "src/components/sessions/WeatherCompanion.tsx",
      "utf8",
    );
    expect(source).toContain("staleTime: 15 * 60 * 1000");
    expect(source).toContain("staleTime: 30 * 60 * 1000");
    // The old 2-hour AQI window is gone.
    expect(source).not.toContain("staleTime: 2 * 60 * 60 * 1000");
  });
});
