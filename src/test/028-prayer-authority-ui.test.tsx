import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ prayer: vi.fn(), mosque: vi.fn(), track: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => (fn === "prayer" ? mocks.prayer : mocks.mosque),
}));
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: "prayer" }));
vi.mock("@/lib/nearest-mosque.functions", () => ({ getNearestMosque: "mosque" }));
vi.mock("@/lib/analytics", () => ({ track: mocks.track }));

import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";
import { PrayerContextPanel } from "@/components/sessions/PrayerContextPanel";

const official = {
  prayer: "asr",
  label: "Asr",
  time: "16:21",
  before_kickoff: true,
  venue_name: "Court",
  tz: "Asia/Kuala_Lumpur",
  access_verified: true,
  authority: { kind: "official", label: "JAKIM e-Solat", sublabel: "zone WLY01" },
  zone_assignment: {
    method: "nearest-centroid",
    zone: { code: "WLY01", name: "Kuala Lumpur" },
    state: "KUL",
    state_guarded: true,
  },
  fetched_at: 1793700000000,
};
beforeEach(() => {
  mocks.prayer.mockReset();
  mocks.mosque.mockReset();
  mocks.mosque.mockResolvedValue({ found: false, reason: "not_found" });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("prayer source presentation", () => {
  it("shows the official source and separately marks approximate zone assignment", async () => {
    mocks.prayer.mockResolvedValue(official);
    render(<PlayerPrayerCard sessionId="one" lat={3.14} lng={101.69} viewerId="viewer" />);
    await waitFor(() => expect(screen.getByText(/JAKIM e-Solat/)).toBeTruthy());
    const source = screen.getByTestId("prayer-source-attribution").textContent ?? "";
    expect(source).toContain("WLY01");
    expect(source).toMatch(/approximate.*zone/i);
    expect(screen.getByTestId("prayer-data-freshness").getAttribute("data-fetched-at")).toBe(
      String(official.fetched_at),
    );
  });

  it("labels a calculated provider result as estimated", async () => {
    mocks.prayer.mockResolvedValue({
      ...official,
      authority: { kind: "calculated", method: { id: 17, name: "JAKIM method" } },
      zone_assignment: undefined,
      estimated: true,
    });
    render(<PlayerPrayerCard sessionId="two" lat={3.14} lng={101.69} viewerId="viewer" />);
    await waitFor(() =>
      expect(screen.getByTestId("prayer-source-attribution").textContent).toMatch(/estimated/i),
    );
    expect(screen.getByTestId("prayer-source-attribution").textContent).not.toContain("Official");
  });

  it("lets the host retry without exposing raw provider errors", async () => {
    mocks.prayer
      .mockRejectedValueOnce(new Error("private upstream detail"))
      .mockResolvedValueOnce(official);
    render(<PrayerContextPanel sessionId="three" />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert").textContent).not.toContain("private upstream detail");
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(screen.getByText(/JAKIM e-Solat/)).toBeTruthy());
    expect(screen.getByTestId("prayer-context-source").textContent).toMatch(/approximate.*zone/i);
  });

  it("does not invent how many days away a session is when no reminder window matches", async () => {
    mocks.prayer.mockResolvedValue({ ...official, matched_reminder_window: null });
    render(<PrayerContextPanel sessionId="four" />);
    await waitFor(() => expect(screen.getByTestId("prayer-context-source")).toBeTruthy());
    expect(screen.queryByText(/few days away/i)).toBeNull();
  });
});
