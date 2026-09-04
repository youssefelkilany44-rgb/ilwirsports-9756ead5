import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";

const leaderboardData = vi.hoisted(() => ({
  rows: [
    {
      user_id: "u1",
      rank: 4,
      prev_rank: 5,
      score: 7,
      display_name: "Weekly Player",
      username: "weekly-player",
      avatar_url: null,
      display_tier: "free",
      is_verified: false,
      can_organize: false,
      is_self: true,
    },
  ],
  selfRow: {
    user_id: "u1",
    rank: 4,
    prev_rank: 5,
    score: 7,
    display_name: "Weekly Player",
    username: "weekly-player",
    avatar_url: null,
    display_tier: "free",
    is_verified: false,
    can_organize: false,
    is_self: true,
  },
  computedAt: "2026-09-04T00:00:00.000Z",
  total: 1,
}));

const liveTotal = vi.hoisted(() => ({ value: 10_000 }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (path: string) => (options: unknown) => ({ path, options }),
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
}));

// The merged tree pulls @/lib/user-streaks.functions into this module graph, which
// imports the auth middleware. Mocking only useServerFn left createMiddleware and
// createServerFn undefined, so the file failed to load at all. Both are stubbed as
// chainable builders because call sites use .middleware(...).handler(...).
vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    validator: () => chain,
    handler: (fn: unknown) => fn,
    server: () => chain,
    client: () => chain,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createServerFn: () => chain,
    createMiddleware: () => chain,
  };
});

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    if (queryKey[0] === "leaderboard") {
      return { data: leaderboardData, isLoading: false, isError: false, refetch: vi.fn() };
    }
    if (queryKey[0] === "leaderboard-options") {
      return { data: { myClubs: [], cities: [], sports: [] } };
    }
    if (queryKey[0] === "lb-soft-flags") {
      return { data: { detail: {} } };
    }
    return { data: undefined };
  },
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/leaderboards.functions", () => ({
  getLeaderboard: vi.fn(),
  getFriendsLeaderboard: vi.fn(),
  getLeaderboardFilterOptions: vi.fn(),
}));
vi.mock("@/lib/session-arena.functions", () => ({ getLeaderboardSoftFlags: vi.fn() }));
vi.mock("@/hooks/use-my-total-xp", () => ({
  useMyTotalXp: () => ({ totalXp: liveTotal.value, isLoading: false, isError: false }),
}));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => <button>Back</button> }));
vi.mock("@/components/common/XpGuidanceCard", () => ({ XpGuidanceCard: () => null }));
vi.mock("@/components/leaderboards/LiveBadge", () => ({ LiveBadge: () => null }));
vi.mock("@/components/ui/empty-state", () => ({
  EmptyState: () => <div>Empty</div>,
  ErrorState: () => <div>Error</div>,
}));
vi.mock("@/lib/ilwir-quotes", () => ({ pickIlwirQuote: () => "Keep showing up." }));
vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: false }),
}));
vi.mock("@/components/identity/AvatarTier", () => ({ asDisplayTier: (tier: string) => tier }));
vi.mock("@/components/identity/PlayerChip", () => ({
  PlayerChip: ({ displayName }: { displayName: string }) => <span>{displayName}</span>,
}));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => <span aria-hidden /> }));

import { Route } from "@/routes/leaderboards";

function mount() {
  const Component = (Route.options as { component?: React.ComponentType }).component;
  if (!Component) throw new Error("leaderboards route component is missing");
  render(<Component />);
}

describe("leaderboards XP period semantics", () => {
  beforeEach(() => {
    window.localStorage.clear();
    liveTotal.value = 10_000;
  });

  afterEach(() => cleanup());

  it("renders the weekly score instead of the larger lifetime total after selecting Week", () => {
    window.localStorage.setItem(
      "ilwir:leaderboards-prefs:v1",
      JSON.stringify({ board: "xp", period: "all_time", scopeType: "global", scopeValue: "all" }),
    );
    mount();

    expect(document.body.textContent).toContain("10,000 XP");
    fireEvent.click(screen.getByRole("button", { name: "Week" }));

    expect(document.body.textContent).toContain("7 XP");
    expect(document.body.textContent).not.toContain("10,000 XP");
  });

  it("uses the live lifetime total only when All-time is selected", () => {
    window.localStorage.setItem(
      "ilwir:leaderboards-prefs:v1",
      JSON.stringify({ board: "xp", period: "all_time", scopeType: "global", scopeValue: "all" }),
    );
    mount();

    expect(document.body.textContent).toContain("10,000 XP");
    expect(document.body.textContent).not.toContain("7 XP");
  });

  it("renders period controls for the XP board", () => {
    mount();

    expect(screen.getByRole("button", { name: "Week" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Month" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All-time" })).toBeInTheDocument();
  });
});
