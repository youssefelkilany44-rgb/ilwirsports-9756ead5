import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  user: { id: "viewer" } as { id: string } | null,
  getMember: vi.fn(),
  getPublic: vi.fn(),
  handlers: [] as Array<{ config: Record<string, unknown>; callback: (payload: unknown) => void }>,
  status: null as null | ((status: string) => void),
  subscribe: vi.fn(),
  stop: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@/lib/lineup/lineup.functions", () => ({
  getSessionTeamSheets: state.getMember,
  getPublicSessionTeamSheets: state.getPublic,
}));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (
    topic: string,
    configure: (channel: unknown) => void,
    status: (value: string) => void,
  ) => {
    state.subscribe(topic);
    const channel = {
      on: (
        _event: string,
        config: Record<string, unknown>,
        callback: (payload: unknown) => void,
      ) => {
        state.handlers.push({ config, callback });
        return channel;
      },
    };
    configure(channel);
    state.status = status;
    return state.stop;
  },
}));
vi.mock("@/components/ui/drawer", () => {
  const Wrapper = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return {
    Drawer: Wrapper,
    DrawerClose: Wrapper,
    DrawerContent: Wrapper,
    DrawerDescription: Wrapper,
    DrawerFooter: Wrapper,
    DrawerHeader: Wrapper,
    DrawerTitle: Wrapper,
    DrawerTrigger: Wrapper,
  };
});

import { TeamSheetDrawer } from "@/components/sessions/TeamSheetDrawer";

const SESSION = "session-1";
const response = (name: string) => ({
  ok: true,
  teams: [{ id: "team-1", teamIndex: 0, name, color: "#10b981", captainUserId: null, players: [] }],
});

function mount(open = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const draw = (isOpen: boolean) => (
    <QueryClientProvider client={client}>
      <TeamSheetDrawer sessionId={SESSION} open={isOpen} onOpenChange={() => {}} />
    </QueryClientProvider>
  );
  const result = render(draw(open));
  return { ...result, client, draw };
}

beforeEach(() => {
  state.user = { id: "viewer" };
  state.getMember.mockReset();
  state.getPublic.mockReset();
  state.handlers.length = 0;
  state.status = null;
  state.subscribe.mockClear();
  state.stop.mockClear();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("028 team-sheet drawer read states", () => {
  it("offers an accessible retry on a failed read and shows empty only after a successful empty read", async () => {
    state.getMember
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ ok: true, teams: [] });
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load/i);
    expect(screen.queryByText(/no team sheets are available/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText(/no team sheets are available/i)).toBeInTheDocument();
    expect(state.getMember).toHaveBeenCalledTimes(2);
  });
});

describe("028 team-sheet drawer freshness", () => {
  it("refetches authoritative results for fixture, team, member, participant and lineup events", async () => {
    state.getMember.mockResolvedValue(response("Initial"));
    const { client } = mount();
    expect(await screen.findByText("Initial")).toBeInTheDocument();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const tables = [
      "session_fixtures",
      "session_teams",
      "session_team_members",
      "session_participants",
      "session_lineup_spots",
      "session_lineup_settings",
    ];
    for (const table of tables) {
      const handler = state.handlers.find((entry) => entry.config.table === table);
      expect(handler, `missing ${table} event`).toBeDefined();
      expect(handler?.config).toMatchObject({ event: "*", filter: `session_id=eq.${SESSION}` });
      invalidate.mockClear();
      state.getMember.mockResolvedValue(response(`Updated ${table}`));
      act(() => handler!.callback({ eventType: "UPDATE", new: { session_id: SESSION } }));
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-team-sheets", SESSION] });
      expect(await screen.findByText(`Updated ${table}`)).toBeInTheDocument();
    }
  });

  it("keeps the newest roster when a second event arrives during a slower read", async () => {
    let finishOldRead: (value: ReturnType<typeof response>) => void = () => {};
    state.getMember
      .mockResolvedValueOnce(response("Initial"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOldRead = resolve;
          }),
      )
      .mockResolvedValue(response("Updated"));
    mount();
    expect(await screen.findByText("Initial")).toBeInTheDocument();
    const participant = state.handlers.find(
      (entry) => entry.config.table === "session_participants",
    )!;
    act(() => participant.callback({ eventType: "UPDATE", new: { session_id: SESSION } }));
    await waitFor(() => expect(state.getMember).toHaveBeenCalledTimes(2));
    act(() => participant.callback({ eventType: "DELETE", old: { session_id: SESSION } }));
    expect(await screen.findByText("Updated")).toBeInTheDocument();
    await act(async () => {
      finishOldRead(response("Obsolete"));
      await Promise.resolve();
    });
    expect(screen.getByText("Updated")).toBeInTheDocument();
    expect(screen.queryByText("Obsolete")).not.toBeInTheDocument();
  });

  it("reconciles on reconnect and visibility, then removes the channel and listener on close", async () => {
    state.getMember.mockResolvedValue(response("Initial"));
    const { client, rerender, draw } = mount();
    expect(await screen.findByText("Initial")).toBeInTheDocument();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    act(() => state.status?.("SUBSCRIBED"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-team-sheets", SESSION] });
    invalidate.mockClear();
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-team-sheets", SESSION] });
    rerender(draw(false));
    expect(state.stop).toHaveBeenCalledTimes(1);
    invalidate.mockClear();
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("refreshes anonymous viewers while open without subscribing to restricted rows", async () => {
    vi.useFakeTimers();
    state.user = null;
    state.getPublic.mockResolvedValue(response("Public"));
    const { rerender, draw } = mount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(state.getPublic).toHaveBeenCalledTimes(1);
    expect(state.subscribe).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(state.getPublic).toHaveBeenCalledTimes(2);
    rerender(draw(false));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(state.getPublic).toHaveBeenCalledTimes(2);
  });
});
