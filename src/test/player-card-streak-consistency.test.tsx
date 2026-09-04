import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    if (queryKey[0] === "player-insights") {
      return { data: { archetype: "The Regular", insights: [], tagline: null } };
    }
    return {
      data: {
        stats: [],
        rank: { title: "Rising Rookie", tier: "bronze" },
        streak: { current: 1, best: 3 },
        consistency: 60,
        wins: 0,
        ilwirId: "ABC12345",
        liveStatus: "idle",
      },
    };
  },
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/player-insights.functions", () => ({ getPlayerInsights: vi.fn() }));
vi.mock("@/lib/athlete-stats.functions", () => ({ getAthleteStats: vi.fn() }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => ({ tier: "free" }) }));
vi.mock("@/lib/membership-perks", () => ({
  hasPerk: () => false,
  requiredTierFor: () => "pro",
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
}));
vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: { children: React.ReactNode }) => (
      <div {...props}>{children}</div>
    ),
    span: ({ children, ...props }: { children: React.ReactNode }) => (
      <span {...props}>{children}</span>
    ),
  },
  useReducedMotion: () => true,
}));
vi.mock("@/components/identity/AvatarTier", () => ({
  AvatarTier: () => <div aria-hidden="true" />,
  asDisplayTier: (tier: string) => tier,
}));
vi.mock("@/components/identity/TierName", () => ({
  TierName: ({ name }: { name: string }) => <span>{name}</span>,
}));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({
  DiamondIcon: () => <span aria-hidden="true" />,
}));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

import { PlayerCard } from "@/components/profile/PlayerCard";

describe("PlayerCard streak metric", () => {
  afterEach(() => cleanup());

  it("renders the canonical longest streak instead of the reputation best-day copy", () => {
    render(
      <PlayerCard
        name="Weekly Player"
        initial="W"
        level={1}
        displayTier="free"
        streak={{ currentDays: 1, longestDays: 1 }}
      />,
    );

    expect(screen.getByText("Longest 1")).toBeInTheDocument();
    expect(screen.queryByText("Best 3")).toBeNull();
  });
});
