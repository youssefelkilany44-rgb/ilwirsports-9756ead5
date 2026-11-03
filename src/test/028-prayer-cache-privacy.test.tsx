import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ prayer: vi.fn(), mosque: vi.fn(), track: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn === "prayer" ? mocks.prayer : mocks.mosque,
}));
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: "prayer" }));
vi.mock("@/lib/nearest-mosque.functions", () => ({ getNearestMosque: "mosque" }));
vi.mock("@/lib/analytics", () => ({ track: mocks.track }));

import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";

const sessionId = "11111111-1111-4111-8111-111111111111";
const prayer = {
  prayer: "asr", label: "Asr", time: "16:21", before_kickoff: true,
  venue_name: "Private training venue", tz: "Asia/Kuala_Lumpur", access_verified: true,
};
const base = { sessionId, lat: 3.14, lng: 101.69, viewerId: "viewer-a", startAt: "2026-11-04T10:00:00Z" };

beforeEach(() => {
  localStorage.clear();
  mocks.prayer.mockReset();
  mocks.mosque.mockReset();
  mocks.mosque.mockResolvedValue({ found: false, reason: "not_found" });
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe("session prayer cached-data authorization", () => {
  it("does not restore legacy private data after visibility is denied", async () => {
    localStorage.setItem(`ilwir:prayer_last_good:${sessionId}`, JSON.stringify({ at: Date.now(), val: prayer }));
    mocks.prayer.mockResolvedValue({ reason: "unavailable", access_verified: false });
    const view = render(<PlayerPrayerCard {...base} viewerId="viewer-b" />);
    await waitFor(() => expect(view.container.textContent).toContain("Prayer times unavailable"));
    expect(view.container.textContent).not.toContain("4:21 PM");
  });

  it("does not show the previous actor's prayer after account switch", async () => {
    mocks.prayer.mockResolvedValueOnce(prayer).mockResolvedValueOnce({ reason: "unavailable", access_verified: false });
    const view = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(view.container.textContent).toContain("4:21 PM"));
    view.rerender(<PlayerPrayerCard {...base} viewerId="viewer-b" />);
    await waitFor(() => expect(view.container.textContent).toContain("Prayer times unavailable"));
    expect(view.container.textContent).not.toContain("4:21 PM");
  });

  it("does not reuse a cached result for changed venue coordinates", async () => {
    mocks.prayer.mockResolvedValueOnce(prayer).mockResolvedValueOnce({ reason: "unavailable", access_verified: true });
    const view = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(view.container.textContent).toContain("4:21 PM"));
    view.rerender(<PlayerPrayerCard {...base} lat={3.5} />);
    await waitFor(() => expect(view.container.textContent).toContain("Prayer times unavailable"));
    expect(view.container.textContent).not.toContain("4:21 PM");
  });

  it("may show a labelled saved result only when the same viewer's access was revalidated", async () => {
    mocks.prayer.mockResolvedValueOnce(prayer).mockResolvedValueOnce({ reason: "unavailable", access_verified: true });
    const first = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(first.container.textContent).toContain("4:21 PM"));
    first.unmount();
    const second = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(second.container.textContent).toContain("4:21 PM"));
    expect(second.container.textContent).toMatch(/saved|last known/i);
  });

  it("does not use a saved result if a failed request cannot revalidate access", async () => {
    mocks.prayer.mockResolvedValueOnce(prayer).mockRejectedValueOnce(new Error("network unavailable"));
    const first = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(first.container.textContent).toContain("4:21 PM"));
    first.unmount();
    const second = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(second.container.textContent).toContain("Prayer times unavailable"));
    expect(second.container.textContent).not.toContain("4:21 PM");
  });

  it("does not show a saved nearby mosque after the same viewer loses session access", async () => {
    mocks.prayer.mockResolvedValueOnce(prayer).mockResolvedValueOnce({ reason: "unavailable", access_verified: false });
    mocks.mosque.mockResolvedValueOnce({ found: true, name: "Private venue mosque", distance_m: 120,
      osm_url: "https://www.openstreetmap.org/node/1" })
      .mockResolvedValueOnce({ found: false, reason: "unavailable" });
    const first = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(first.container.textContent).toContain("Private venue mosque"));
    first.unmount();
    const second = render(<PlayerPrayerCard {...base} />);
    await waitFor(() => expect(second.container.textContent).toContain("Prayer times unavailable"));
    expect(second.container.textContent).not.toContain("Private venue mosque");
  });

  it("explains missing coordinates instead of claiming no prayer falls near kickoff", async () => {
    mocks.prayer.mockResolvedValue({ reason: "no_coords", before_kickoff: false, access_verified: true });
    const view = render(<PlayerPrayerCard {...base} lat={null} lng={null} />);
    await waitFor(() => expect(view.container.textContent).toMatch(/coordinates.*unavailable/i));
    expect(view.container.textContent).not.toContain("No fard prayer falls near kickoff");
  });

  it("does not request a mosque for an unset 0,0 location", async () => {
    mocks.prayer.mockResolvedValue(prayer);
    const view = render(<PlayerPrayerCard {...base} lat={0} lng={0} />);
    await waitFor(() => expect(view.container.textContent).toContain("4:21 PM"));
    expect(mocks.mosque).not.toHaveBeenCalled();
  });
});
