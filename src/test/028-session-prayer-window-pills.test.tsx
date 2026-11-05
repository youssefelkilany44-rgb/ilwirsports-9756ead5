// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionPrayerWindowPills } from "@/components/sessions/SessionPrayerWindowPills";

const mocks = vi.hoisted(() => ({
  fetchContext: vi.fn(),
  canonical: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mocks.fetchContext }));
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: "getVenuePrayerContext" }));
vi.mock("@/lib/prayer-canonical", () => ({ getCanonicalPrayerTimes: mocks.canonical }));

const authorized = { access_verified: true, tz: "Asia/Kuala_Lumpur" };

function canonicalDay(at: Date) {
  return {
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
  };
}

function renderPills() {
  return render(
    <SessionPrayerWindowPills
      sessionId="55555555-5555-4555-8555-555555555555"
      viewerId="viewer-1"
      lat={3.139}
      lng={101.6869}
      startAt="2026-11-05T13:00:00.000Z"
      endAt="2026-11-05T14:00:00.000Z"
    />,
  );
}

beforeEach(() => {
  mocks.fetchContext.mockReset().mockResolvedValue(authorized);
  mocks.canonical.mockReset().mockImplementation(async ({ at }: { at: Date }) => canonicalDay(at));
});

afterEach(() => {
  cleanup();
});

describe("session prayer-window pills", () => {
  it("shows only canonical prayer times that overlap the session window", async () => {
    renderPills();

    const pills = await screen.findByTestId("session-prayer-window-pills");
    expect(pills.textContent).toContain("Isha");
    expect(pills.textContent).toContain("9:30 PM");
    expect(pills.textContent).not.toContain("Fajr");
    expect(screen.getByText(/JAKIM e-Solat/)).toBeTruthy();
  });

  it("does not request coordinates or expose timings when session access is denied", async () => {
    mocks.fetchContext.mockResolvedValue({ access_verified: false });
    renderPills();

    await waitFor(() => expect(mocks.fetchContext).toHaveBeenCalledTimes(1));
    expect(mocks.canonical).not.toHaveBeenCalled();
    expect(screen.queryByTestId("session-prayer-window-pills")).toBeNull();
  });

  it.each([
    ["missing", null],
    ["invalid", "Mars/Phobos"],
  ])("does not treat canonical wall-clock times as UTC when the venue timezone is %s and the provider returns none", async (_label, timezone) => {
    mocks.fetchContext.mockResolvedValue({ ...authorized, tz: timezone });
    mocks.canonical.mockImplementation(async ({ at }: { at: Date }) => ({
      ...canonicalDay(at),
      timezone: null,
    }));
    renderPills();

    expect(await screen.findByText(/venue timezone could not be verified/i)).toBeTruthy();
    expect(screen.queryByText("Dhuhr")).toBeNull();
    expect(screen.queryByText("Isha")).toBeNull();
  });

  it("uses the verified venue timezone when a canonical result has an invalid timezone", async () => {
    mocks.canonical.mockImplementation(async ({ at }: { at: Date }) => ({
      ...canonicalDay(at),
      timezone: "Mars/Phobos",
    }));
    renderPills();

    const pills = await screen.findByTestId("session-prayer-window-pills");
    expect(pills.textContent).toContain("Isha");
    expect(pills.textContent).toContain("9:30 PM");
    expect(pills.textContent).not.toContain("Dhuhr");
  });

  it("offers a retry after canonical timing lookup fails", async () => {
    mocks.canonical.mockRejectedValueOnce(new Error("provider details must stay hidden"));
    renderPills();

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

    await waitFor(() => expect(mocks.canonical).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Isha")).toBeTruthy();
    expect(screen.queryByText(/provider details must stay hidden/i)).toBeNull();
  });
});
