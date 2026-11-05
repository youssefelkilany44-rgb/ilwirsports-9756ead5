// @vitest-environment happy-dom
/**
 * 029 T022 / FR-011 — the session route mounts the MAP worker's prayer-window
 * pills for the host and joined players only, near kickoff.
 *
 * Two layers:
 *   - route contract: the mount is role-guarded and passes the component's real
 *     props (read from source, because mounting the whole route needs a live
 *     router and server functions).
 *   - component behaviour: missing coordinates and a changed kickoff time must
 *     not fabricate times.
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SessionPrayerWindowPills } from "@/components/sessions/SessionPrayerWindowPills";

const mocks = vi.hoisted(() => ({ fetchContext: vi.fn(), canonical: vi.fn() }));

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mocks.fetchContext }));
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: "getVenuePrayerContext" }));
vi.mock("@/lib/prayer-canonical", () => ({ getCanonicalPrayerTimes: mocks.canonical }));

const ROUTE = readFileSync(join(process.cwd(), "src/routes/sessions.$sessionId.tsx"), "utf8");
// 030 T020 moved the mount into the single VenuePrayerSurface; the role gate and
// the real props are now asserted on that owner, not on the route.
const SURFACE = readFileSync(
  join(process.cwd(), "src/components/sessions/VenuePrayerSurface.tsx"),
  "utf8",
);

const canonicalDay = (at: Date) => ({
  date: at.toISOString().slice(0, 10),
  timezone: "Asia/Kuala_Lumpur",
  prayers: [
    { key: "fajr", label: "Fajr", time: "05:30" },
    { key: "dhuhr", label: "Dhuhr", time: "13:00" },
    { key: "asr", label: "Asr", time: "16:30" },
    { key: "maghrib", label: "Maghrib", time: "19:00" },
    { key: "isha", label: "Isha", time: "21:30" },
  ],
  authority: { kind: "official", label: "JAKIM e-Solat", sublabel: "zone WLY01" },
  estimated: false,
});

beforeEach(() => {
  mocks.fetchContext.mockReset().mockResolvedValue({ access_verified: true, tz: "Asia/Kuala_Lumpur" });
  mocks.canonical.mockReset().mockImplementation(async ({ at }: { at: Date }) => canonicalDay(at));
});
afterEach(cleanup);

describe("029 session prayer mount", () => {
  it("mounts the pills for the host and joined players only", () => {
    // Role guard: host OR joined player, never a bare visitor or waitlisted user.
    expect(SURFACE).toMatch(
      /\(isHost \|\| isJoinedPlayer\)[\s\S]{0,300}<SessionPrayerWindowPills/,
    );
    expect(SURFACE).toContain(
      'import { SessionPrayerWindowPills } from "@/components/sessions/SessionPrayerWindowPills"',
    );
    // Not rendered for a past session, and only when a kickoff exists.
    expect(SURFACE).toContain("showPrayer && (isHost || isJoinedPlayer)");
    expect(SURFACE).toContain("const showPrayer = !!startAt && !isPastSession;");
    // The route mounts the single surface once.
    expect(ROUTE.match(/<VenuePrayerSurface/g) ?? []).toHaveLength(1);
  });

  it("passes the component's real props from the route", () => {
    const mount = SURFACE.slice(SURFACE.indexOf("<SessionPrayerWindowPills"));
    const block = mount.slice(0, mount.indexOf("/>"));
    for (const prop of ["sessionId", "viewerId", "lat", "lng", "startAt", "endAt"]) {
      expect(block).toContain(`${prop}=`);
    }
  });

  it("shows overlapping canonical times for a permitted viewer", async () => {
    render(
      <SessionPrayerWindowPills
        sessionId="55555555-5555-4555-8555-555555555555"
        viewerId="viewer-1"
        lat={3.139}
        lng={101.6869}
        startAt="2026-11-05T13:00:00.000Z"
        endAt="2026-11-05T14:00:00.000Z"
      />,
    );
    const pills = await screen.findByTestId("session-prayer-window-pills");
    expect(pills.textContent).toContain("Isha");
    expect(pills.textContent).not.toContain("Fajr");
  });

  it("does not invent times when coordinates are missing", async () => {
    render(
      <SessionPrayerWindowPills
        sessionId="55555555-5555-4555-8555-555555555555"
        viewerId="viewer-1"
        lat={null}
        lng={null}
        startAt="2026-11-05T13:00:00.000Z"
        endAt="2026-11-05T14:00:00.000Z"
      />,
    );
    await waitFor(() => expect(mocks.canonical).not.toHaveBeenCalled());
    const pills = await screen.findByTestId("session-prayer-window-pills");
    // Honest message, and no fabricated prayer labels.
    expect(pills.textContent).toMatch(/unavailable because the venue or session time is missing/i);
    for (const label of ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"]) {
      expect(pills.textContent).not.toContain(label);
    }
  });

  it("recomputes when the kickoff time changes", async () => {
    const props = {
      sessionId: "55555555-5555-4555-8555-555555555555",
      viewerId: "viewer-1",
      lat: 3.139,
      lng: 101.6869,
    };
    const view = render(
      <SessionPrayerWindowPills {...props} startAt="2026-11-05T05:00:00.000Z" endAt="2026-11-05T06:00:00.000Z" />,
    );
    await screen.findByTestId("session-prayer-window-pills");
    const firstCalls = mocks.canonical.mock.calls.length;
    expect(firstCalls).toBeGreaterThan(0);

    view.rerender(
      <SessionPrayerWindowPills {...props} startAt="2026-11-05T10:30:00.000Z" endAt="2026-11-05T11:30:00.000Z" />,
    );
    await waitFor(() => expect(mocks.canonical.mock.calls.length).toBeGreaterThan(firstCalls));
    // The new window includes Maghrib (19:00), which the first window did not.
    const pills = await screen.findByTestId("session-prayer-window-pills");
    expect(pills.textContent).toContain("Maghrib");
  });
});
