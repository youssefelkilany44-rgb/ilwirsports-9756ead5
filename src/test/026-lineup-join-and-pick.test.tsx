import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  lineupData: null as any,
  queryClient: { invalidateQueries: vi.fn() },
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => state.queryClient,
  useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => ({
    data: queryKey[0] === "session-lineup" ? state.lineupData : null,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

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

import { SessionLineupBlock } from "@/components/lineup/SessionLineupBlock";

function memberLineup() {
  return {
    sessionId: "session-026",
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
    spots: [],
    mySpot: null,
    canEdit: false,
  };
}

function publicGuestLineup() {
  return {
    sessionId: "session-026",
    enabled: true,
    teamCount: 2,
    formation: "1-2-1",
    teams: [
      { index: 0, name: "Team Green", color: "green" },
      { index: 1, name: "Team Gold", color: "gold" },
    ],
    positionLimits: { SUB: 2 },
    isPublic: true,
    filledByTeam: [0, 0],
    spots: [],
  };
}

describe("026 T001 lineup join and pick", () => {
  beforeEach(() => {
    state.lineupData = { kind: "member", view: memberLineup() };
  });

  afterEach(() => cleanup());

  it("lets a signed-in player without a participant spot pick an open pitch slot", () => {
    const onPick = vi.fn();
    render(
      <SessionLineupBlock
        sessionId="session-026"
        viewerId="player-026"
        canPick={false}
        canJoinAndPick
        onPick={onPick}
      />,
    );

    const pickButtons = screen.getAllByRole("button", { name: /^Pick .* in Team Green$/ });
    expect(pickButtons.length).toBeGreaterThan(0);
    expect(pickButtons[0]).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Pick your spot" })).toBeNull();

    fireEvent.click(pickButtons[0]);

    expect(onPick).toHaveBeenCalledWith(0, "GK");
  });

  it("keeps signed-out guests in view mode even if join-pick is requested", () => {
    const onPick = vi.fn();
    state.lineupData = { kind: "guest", view: publicGuestLineup() };

    render(
      <SessionLineupBlock
        sessionId="session-026"
        viewerId={null}
        canPick={false}
        canJoinAndPick
        onPick={onPick}
      />,
    );

    expect(screen.queryByRole("button", { name: /^Pick / })).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });
});
