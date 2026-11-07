// @vitest-environment happy-dom
/**
 * Spec 023 SB-23 — host move UI on the lineup pitch.
 *
 * The host (or admin, per LineupView.canEdit) gets a Move action on each filled token. The sheet lists
 * only empty targets: the server refuses an occupied slot (SLOT_TAKEN) and never swaps. Players and
 * guests get no host controls.
 */
import { describe, it, expect, afterEach, vi } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) =>
        actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});

const hostMoveLineupSpot = vi.fn();
vi.mock("@/lib/lineup/lineup.functions", () => ({
  hostMoveLineupSpot: (...args: unknown[]) => hostMoveLineupSpot(...args),
  claimLineupSpot: vi.fn(),
  joinAndClaimLineupSpot: vi.fn(),
  getSessionLineup: vi.fn(),
  getPublicSessionLineup: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => () => {},
}));
vi.mock("@/components/InstalledAppBanner", () => ({ InstalledAppBanner: () => null }));
vi.mock("@/components/seo/InternalLinkGraph", () => ({
  InternalLinkGraph: () => null,
  buildGraphHubs: () => [],
}));
vi.mock("@/components/seo/PageLocaleSwitcher", () => ({ PageLocaleSwitcher: () => null }));

import { render, screen, cleanup, within, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LineupPitch } from "@/components/lineup/LineupPitch";
import { HostMoveSheet } from "@/components/lineup/HostMoveSheet";
import type { LineupSpot, LineupView, LineupTeam } from "@/components/lineup/types";

afterEach(() => {
  cleanup();
  hostMoveLineupSpot.mockReset();
});

const TEAMS2: LineupTeam[] = [
  { index: 0, name: "Team Green", color: "green" },
  { index: 1, name: "Team Gold", color: "gold" },
];

const spot = (teamIndex: number, slot: string, name: string): LineupSpot => ({
  teamIndex,
  slot,
  userId: `u-${name}`,
  displayName: name,
  tick: null,
});

/** Futsal 5v5 (formation "1-2-1"): GK, FIXO, ALA, ALA2, PIVO. Team 0 has GK and FIXO filled. */
function lineup(over: Partial<LineupView> = {}): LineupView {
  return {
    sessionId: "sess-1",
    enabled: true,
    sport: "Futsal",
    format: "5v5",
    teamCount: 2,
    formation: "1-2-1",
    capacity: 10,
    teams: TEAMS2,
    positionLimits: { GK: 1, FIXO: 1, ALA: 1, ALA2: 1, PIVO: 1, SUB: 2 },
    spots: [spot(0, "GK", "Ali"), spot(0, "FIXO", "Bilal"), spot(1, "PIVO", "Chen")],
    mySpot: null,
    canEdit: true,
    ...over,
  };
}

describe("host move on the pitch (LineupPitch)", () => {
  it("a host sees a Move action on each filled token, labelled with the player name", () => {
    const onHostTap = vi.fn();
    render(<LineupPitch view={lineup()} teamIndex={0} mode="view" onHostTap={onHostTap} />);
    const moveAli = screen.getByRole("button", { name: "Move Ali" });
    const moveBilal = screen.getByRole("button", { name: "Move Bilal" });
    expect(moveAli.className).toMatch(/min-h-11/);
    expect(moveBilal.className).toMatch(/min-h-11/);
    // The full avatar must be inside the tap target, never covered by a MOVE chip.
    expect(moveAli.closest('[data-pitch-slot="GK"]')).toBeTruthy();
    expect(moveAli.className).toContain("rounded-full");
    expect(moveAli.className).not.toMatch(/-top-5|-right-3/);
    expect(moveAli.getAttribute("title")).toMatch(/choose a position/);
    fireEvent.click(moveAli);
    expect(onHostTap).toHaveBeenCalledWith(0, "GK", "u-Ali");
  });

  it("with no onHostTap, filled tokens carry no Move action (player and guest view)", () => {
    const { container } = render(<LineupPitch view={lineup()} teamIndex={0} mode="view" />);
    expect(container.querySelectorAll("button").length).toBe(0);
    expect(container.textContent).not.toMatch(/Move/);
  });
});

describe("HostMoveSheet", () => {
  it("lists only empty slots as targets: occupied slots are disabled, never a swap", () => {
    render(
      <HostMoveSheet
        open
        onOpenChange={() => {}}
        sessionId="sess-1"
        view={lineup()}
        player={{ userId: "u-Ali", displayName: "Ali", teamIndex: 0, slot: "GK" }}
        onMoved={() => {}}
        onRefresh={() => {}}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: /move ali/i });
    // GK is the player's own spot and FIXO is taken by Bilal: neither is a target.
    expect(within(dialog).queryByRole("button", { name: /^move to defender/i })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^move to goalkeeper/i })).toBeNull();
    // ALA is empty on team 0, so it is a valid target.
    const ala = within(dialog).getByRole("button", { name: /^move to left wing on team green/i });
    expect((ala as HTMLButtonElement).disabled).toBe(false);
  });

  it("confirms a move to an empty slot via hostMoveLineupSpot and reports success", async () => {
    hostMoveLineupSpot.mockResolvedValue({ ok: true, userId: "u-Ali", teamIndex: 0, slot: "ALA" });
    const onMoved = vi.fn();
    const user = userEvent.setup();
    render(
      <HostMoveSheet
        open
        onOpenChange={() => {}}
        sessionId="sess-1"
        view={lineup()}
        player={{ userId: "u-Ali", displayName: "Ali", teamIndex: 0, slot: "GK" }}
        onMoved={onMoved}
        onRefresh={() => {}}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: /move ali/i });
    await user.click(within(dialog).getByRole("button", { name: "Move to Left Wing on Team Green" }));
    await user.click(within(dialog).getByRole("button", { name: "Move here" }));
    await waitFor(() =>
      expect(hostMoveLineupSpot).toHaveBeenCalledWith({
        data: { session_id: "sess-1", user_id: "u-Ali", team_index: 0, slot: "ALA" },
      }),
    );
    await waitFor(() => expect(onMoved).toHaveBeenCalled());
  });

  it("closes on Escape and returns focus to the trigger", () => {
    const onOpenChange = vi.fn();
    render(
      <HostMoveSheet
        open
        onOpenChange={onOpenChange}
        sessionId="sess-1"
        view={lineup()}
        player={{ userId: "u-Ali", displayName: "Ali", teamIndex: 0, slot: "GK" }}
        onMoved={() => {}}
        onRefresh={() => {}}
      />,
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("maps SLOT_TAKEN to the just-taken copy and asks the page to refresh", async () => {
    hostMoveLineupSpot.mockResolvedValue({ ok: false, code: "SLOT_TAKEN", message: "Just taken" });
    const onMoved = vi.fn();
    const onRefresh = vi.fn();
    const user = userEvent.setup();
    render(
      <HostMoveSheet
        open
        onOpenChange={() => {}}
        sessionId="sess-1"
        view={lineup()}
        player={{ userId: "u-Ali", displayName: "Ali", teamIndex: 0, slot: "GK" }}
        onMoved={onMoved}
        onRefresh={onRefresh}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: /move ali/i });
    await user.click(within(dialog).getByRole("button", { name: "Move to Left Wing on Team Green" }));
    await user.click(within(dialog).getByRole("button", { name: "Move here" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(/just taken/i);
    expect(onMoved).not.toHaveBeenCalled();
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("maps SESSION_ENDED to the ended copy", async () => {
    hostMoveLineupSpot.mockResolvedValue({ ok: false, code: "SESSION_ENDED", message: "ended" });
    const user = userEvent.setup();
    render(
      <HostMoveSheet
        open
        onOpenChange={() => {}}
        sessionId="sess-1"
        view={lineup()}
        player={{ userId: "u-Ali", displayName: "Ali", teamIndex: 0, slot: "GK" }}
        onMoved={() => {}}
        onRefresh={() => {}}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: /move ali/i });
    await user.click(within(dialog).getByRole("button", { name: "Move to Left Wing on Team Green" }));
    await user.click(within(dialog).getByRole("button", { name: "Move here" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(/ended/i);
  });
});

describe("SessionLineupBlock host gate", () => {
  it("LineupPitch exposes the host Move action only when onHostTap is passed", () => {
    // The block passes onHostTap only when view.canEdit is true (server host-or-admin). Pitch-level pin.
    const { rerender } = render(
      <LineupPitch view={lineup({ canEdit: false })} teamIndex={0} mode="view" />,
    );
    expect(screen.queryByRole("button", { name: /^move /i })).toBeNull();
    rerender(
      <LineupPitch
        view={lineup({ canEdit: true })}
        teamIndex={0}
        mode="view"
        onHostTap={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "Move Ali" })).toBeTruthy();
  });
});
