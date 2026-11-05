// @vitest-environment happy-dom
/**
 * 030 T020 regression — a live 375px pass found THREE Retry buttons inside the
 * "unified" surface: the surface's own plus two child mosque retries. The old
 * source-contract test only counted buttons in VenuePrayerSurface.tsx and could
 * not see children. This mounts the surface with failure-state children and
 * asserts the real DOM has exactly ONE Retry.
 */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";

// This repo runs Vitest with globals: false, so Testing Library's automatic
// afterEach cleanup is not registered. Without this, each render stays in the
// document and later assertions count retry buttons from earlier cases.
afterEach(() => cleanup());

const h = vi.hoisted(() => ({ mounts: 0 }));

// Function declarations are hoisted, so vi.mock factories can use this helper.
function mockChild(label: string) {
  return function MockChild(props: { embedded?: boolean }) {
    h.mounts += 1;
    return (
      <div data-child={label}>
        <span>{label} unavailable</span>
        {props.embedded ? null : <button type="button">Retry {label}</button>}
      </div>
    );
  };
}

vi.mock("@/components/sessions/WeatherCompanion", () => ({
  WeatherCompanion: mockChild("weather"),
}));
// The real host callout has no Retry at all, so its mock must not invent one.
vi.mock("@/components/sessions/PrayerAwareCallout", () => ({
  PrayerAwareCallout: () => (
    <div data-child="host-prayer">
      <span>host-prayer unavailable</span>
    </div>
  ),
}));
vi.mock("@/components/sessions/PlayerPrayerCard", () => ({
  PlayerPrayerCard: mockChild("player-prayer"),
}));
vi.mock("@/components/sessions/SessionPrayerWindowPills", () => ({
  SessionPrayerWindowPills: mockChild("prayer-windows"),
}));
vi.mock("@/components/sessions/PremiumSessionMap", () => ({
  PremiumSessionMap: mockChild("map"),
}));
vi.mock("@/components/sessions/DeferredMapMount", () => ({
  DeferredMapMount: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="deferred-map">{children}</div>
  ),
}));

import { VenuePrayerSurface } from "@/components/sessions/VenuePrayerSurface";

const base = {
  sessionId: "session-030-retry",
  viewerId: "viewer-030-retry",
  lat: 3.139,
  lng: 101.6869,
  startAt: "2026-11-07T15:12:00.000Z",
  endAt: "2026-11-07T16:42:00.000Z",
  venueType: "outdoor",
  title: "Sunday Kickabout",
  venueName: "Arena Sukan",
  venueAddress: "Kuala Lumpur",
  sport: "Football",
  playFormat: "11v11",
  joinedCount: 4,
  capacity: 22,
  isHost: false,
  isJoinedPlayer: true,
  isPastSession: false,
  joinsLocked: false,
};

describe("030 T020 — one retry in the real DOM", () => {
  it("renders exactly one Retry even when every child is in a failure state", () => {
    h.mounts = 0;
    render(<VenuePrayerSurface {...base} />);
    const retries = screen.getAllByRole("button", { name: /retry/i });
    expect(retries).toHaveLength(1);
    expect(retries[0]).toHaveAttribute("aria-label", "Retry venue and prayer data");
    // Honest failure copy is NOT suppressed — only the duplicate buttons are.
    expect(screen.getByText("weather unavailable")).toBeInTheDocument();
    expect(screen.getByText("player-prayer unavailable")).toBeInTheDocument();
    expect(screen.getByText("prayer-windows unavailable")).toBeInTheDocument();
    expect(screen.getByText("map unavailable")).toBeInTheDocument();
  });

  it("keeps one Retry for the host view too (host callout instead of player card)", () => {
    h.mounts = 0;
    render(<VenuePrayerSurface {...base} isHost isJoinedPlayer={false} />);
    expect(screen.getAllByRole("button", { name: /retry/i })).toHaveLength(1);
    expect(screen.getByText("host-prayer unavailable")).toBeInTheDocument();
    expect(screen.queryByText("player-prayer unavailable")).not.toBeInTheDocument();
  });

  it("remounts every child from the single Retry", () => {
    h.mounts = 0;
    render(<VenuePrayerSurface {...base} />);
    const before = h.mounts;
    expect(before).toBeGreaterThanOrEqual(4);
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    // The keyed wrapper unmounts and remounts all four children.
    expect(h.mounts).toBeGreaterThanOrEqual(before + 4);
    expect(screen.getAllByRole("button", { name: /retry/i })).toHaveLength(1);
  });

  it("hides weather and prayer for a past session, keeps the venue map, still one Retry", () => {
    h.mounts = 0;
    render(<VenuePrayerSurface {...base} isPastSession />);
    expect(screen.getAllByRole("button", { name: /retry/i })).toHaveLength(1);
    // The original route also kept the map for a past session; T020 preserved it.
    expect(screen.getByText("map unavailable")).toBeInTheDocument();
    expect(screen.queryByText("weather unavailable")).not.toBeInTheDocument();
    expect(screen.queryByText("player-prayer unavailable")).not.toBeInTheDocument();
    expect(screen.queryByText("prayer-windows unavailable")).not.toBeInTheDocument();
  });
});
