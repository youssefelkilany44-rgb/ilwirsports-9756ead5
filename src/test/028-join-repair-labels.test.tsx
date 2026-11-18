import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";

const mocks = vi.hoisted(() => ({
  claimLineupSpot: vi.fn(),
  joinAndClaimLineupSpot: vi.fn(),
  joinAndClaimSplitLineupSpot: vi.fn(),
  openWhatsAppShare: vi.fn(),
}));

vi.mock("@/lib/lineup/lineup.functions", () => ({
  claimLineupSpot: mocks.claimLineupSpot,
  joinAndClaimLineupSpot: mocks.joinAndClaimLineupSpot,
  joinAndClaimSplitLineupSpot: mocks.joinAndClaimSplitLineupSpot,
}));
vi.mock("@/lib/external-open", () => ({ openWhatsAppShare: mocks.openWhatsAppShare }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
vi.mock("@/components/ui/ilwir", () => ({
  PremiumButton: ({ children, onClick, disabled, loading }: any) => (
    <button type="button" onClick={onClick} disabled={disabled || loading}>
      {children}
    </button>
  ),
  PremiumSheet: ({ open, title, children }: any) =>
    open ? <div role="dialog" aria-label={title}>{children}</div> : null,
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: any) => <>{children}</>,
  DialogContent: ({ children }: any) => <div role="dialog">{children}</div>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogHeader: ({ children }: any) => <header>{children}</header>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));

import { PickSpotSheet } from "@/components/lineup/PickSpotSheet";
import { ShareLineupButton, YoureInSheet } from "@/components/lineup/YoureInSheet";
import { buildLineupShareText } from "@/components/lineup/SessionLineupBlock";
import { formationsFor } from "@/lib/lineup/formations";

const view: any = {
  sessionId: "session-028",
  enabled: true,
  sport: "Futsal",
  format: "5v5",
  teamCount: 2,
  formation: "1-2-1",
  teams: [
    { index: 0, name: "Team Green", color: "green" },
    { index: 1, name: "Team Gold", color: "gold" },
  ],
  positionLimits: { SUB: 2 },
  spots: [
    {
      teamIndex: 0,
      slot: "ALA",
      userId: "player-028",
      displayName: "Amir",
      tick: { symbol: "✅", label: "Confirmed" },
    },
  ],
  mySpot: null,
  canEdit: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claimLineupSpot.mockResolvedValue({ ok: true });
  mocks.joinAndClaimLineupSpot.mockResolvedValue({ ok: true, status: "joined" });
  mocks.joinAndClaimSplitLineupSpot.mockResolvedValue({ ok: true, status: "joined" });
  mocks.openWhatsAppShare.mockReturnValue({ ok: true, method: "window_open" });
});
afterEach(() => cleanup());

describe("028 join repair: futsal slot presentation", () => {
  it("uses English labels while preserving futsal keys and tactical roles", async () => {
    const formation = formationsFor("Futsal", "5v5").find((item) => item.name === "1-2-1");

    expect(formation?.slots.map((slot) => slot.label)).toEqual([
      "Goalkeeper",
      "Defender",
      "Left Wing",
      "Right Wing",
      "Striker",
    ]);
    expect(formation?.slots.map((slot) => slot.key)).toEqual([
      "GK",
      "FIXO",
      "ALA",
      "ALA2",
      "PIVO",
    ]);
    expect(formation?.slots.map((slot) => slot.role)).toEqual(["GK", "DEF", "MID", "MID", "FWD"]);
    const module = await import("@/lib/lineup/formations") as { lineupSlotLabel?: (...args: string[]) => string };
    expect(module.lineupSlotLabel?.("Futsal", "5v5", "1-2-1", "ALA")).toBe("Left Wing");

    const futsalFormats = [
      {
        format: "4v4",
        name: "2-1",
        labels: ["Goalkeeper", "Left Wing", "Right Wing", "Striker"],
        keys: ["GK", "ALA", "ALA2", "PIVO"],
        roles: ["GK", "DEF", "DEF", "FWD"],
      },
      {
        format: "6v6",
        name: "2-2-1",
        labels: ["Goalkeeper", "Defender", "Defender 2", "Left Wing", "Right Wing", "Striker"],
        keys: ["GK", "FIXO", "FIXO2", "ALA", "ALA2", "PIVO"],
        roles: ["GK", "DEF", "DEF", "MID", "MID", "FWD"],
      },
    ];
    for (const item of futsalFormats) {
      const slots = formationsFor("Futsal", item.format).find((entry) => entry.name === item.name)?.slots;
      expect(slots?.map((slot) => slot.label)).toEqual(item.labels);
      expect(slots?.map((slot) => slot.key)).toEqual(item.keys);
      expect(slots?.map((slot) => slot.role)).toEqual(item.roles);
    }
  });

  it("shows a friendly picker confirmation but sends the stable slot key to atomic join-and-claim", async () => {
    const onDone = vi.fn();
    render(
      <PickSpotSheet
        open
        onOpenChange={vi.fn()}
        sessionId="session-028"
        view={view}
        mode="join"
        isFree
        isSessionFull={false}
        initial={null}
        onJoinPaid={vi.fn(async () => true)}
        onProfileRequired={vi.fn()}
        onJoinWaitlist={vi.fn(async () => undefined)}
        onDone={onDone}
        onRefresh={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Team Green" }));
    fireEvent.click(screen.getByRole("button", { name: "Pick Right Wing in Team Green" }));
    expect(screen.queryByText("Take Right Wing?")).not.toBeNull();
    expect(screen.queryByText("Take ALA2?")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(mocks.joinAndClaimLineupSpot).toHaveBeenCalledTimes(1));
    expect(mocks.joinAndClaimLineupSpot).toHaveBeenCalledWith({
      data: { session_id: "session-028", team_index: 0, slot: "ALA2" },
    });
    expect(onDone).toHaveBeenCalledWith({ teamIndex: 0, slot: "ALA2", mode: "join", free: true });
  });

  it("uses English labels in the joined lineup share text", () => {
    const text = buildLineupShareText({
      view,
      title: "Futsal Friday",
      startAt: "2026-11-04T12:30:00.000Z",
      venue: "Court",
      joinPath: "/sessions/session-028",
      origin: "https://ilwirsports.app",
    });

    expect(text).toContain("Left Wing  Amir ✅");
    expect(text).not.toMatch(/\b(Ala|Fixo|Pivô|ALA)\b/);
  });
});

describe("028 join repair: safe WhatsApp completion sharing", () => {
  it("uses the external WhatsApp handoff with a recovery context", () => {
    const shareText = "Futsal Friday\nTeam Green\n  Winger  Amir ✅";
    render(
      <YoureInSheet
        sessionTitle="Futsal Friday"
        spotLabel="Team Green · Winger"
        tick={{ symbol: "✅", label: "Pending host approval" }}
        shareText={shareText}
        groupUrl={null}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Share to WhatsApp" }));

    expect(mocks.openWhatsAppShare).toHaveBeenCalledWith(shareText, {
      context: "session_lineup_joined",
    });
  });

  it("uses the safe external handoff for host lineup sharing too", async () => {
    const shareText = "Futsal Friday\nTeam Green\n  Winger  Amir ✅";
    render(<ShareLineupButton shareText={shareText} />);

    fireEvent.click(screen.getByRole("button", { name: "Share lineup" }));

    await waitFor(() =>
      expect(mocks.openWhatsAppShare).toHaveBeenCalledWith(shareText, {
        context: "session_lineup_host",
      }),
    );
  });

  it("offers an authorized group link that remains usable when a popup is blocked", () => {
    render(<YoureInSheet sessionTitle="Futsal" spotLabel="Team Green" tick={null}
      shareText="Lineup" groupUrl="https://chat.whatsapp.com/Abcdef123456" onClose={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Open the group" }).getAttribute("href"))
      .toBe("https://chat.whatsapp.com/Abcdef123456");
  });

  it("starts host sharing synchronously even when clipboard access is still pending", () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => new Promise<void>(() => {}) },
    });
    try {
      render(<ShareLineupButton shareText="Lineup" />);
      fireEvent.click(screen.getByRole("button", { name: "Share lineup" }));
      expect(mocks.openWhatsAppShare).toHaveBeenCalledWith("Lineup", { context: "session_lineup_host" });
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});
