import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";

const ranks = vi.hoisted(() => ({
  list: [
    {
      board_type: "xp",
      period: "all_time",
      scope_type: "global",
      scope_value: "all",
      rank: 50,
      prev_rank: 51,
      score: 100,
      next_score: 110,
    },
    {
      board_type: "top_scorers",
      period: "all_time",
      scope_type: "global",
      scope_value: "all",
      rank: 1,
      prev_rank: 2,
      score: 30,
      next_score: null,
    },
    {
      board_type: "top_assists",
      period: "all_time",
      scope_type: "global",
      scope_value: "all",
      rank: 3,
      prev_rank: 4,
      score: 12,
      next_score: 15,
    },
  ],
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: ranks.list }),
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (k: string, params?: { rank?: number; board?: string }) =>
      params?.board ? `${params.rank}|${params.board}` : k,
  }),
}));

vi.mock("@/lib/leaderboards.functions", () => ({
  getMyLeaderboardRanks: vi.fn(),
}));

import { HomeLeaderboardCard } from "@/components/home/HomeLeaderboardCard";

describe("HomeLeaderboardCard board keys (A4 negative control)", () => {
  afterEach(() => cleanup());

  it("surfaces the C3.5 top_scorers board instead of dropping it", () => {
    render(<HomeLeaderboardCard />);
    expect(document.body.textContent).toContain("1|home.leaderboard.topScorers");
  });
});
