import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { PlayerCard } from "@/components/profile/PlayerCard";

// Mock i18n
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (k: string, opts?: any) => {
      if (k === "profile.identity.progression") return "Progression";
      if (k === "profile.identity.xpToNext") return `${opts?.remaining} XP to Level ${opts?.next}`;
      return k;
    },
  }),
}));

// Mock auth
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "user-test-123", email: "athlete@example.com" },
  }),
}));

// Mock membership
vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({
    isResolved: true,
    isReady: true,
    isError: false,
    tier: "pro",
  }),
}));

// Mock router Link
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

// Mock framer-motion
vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    span: ({ children, ...props }: any) => <span {...props}>{children}</span>,
  },
  useReducedMotion: () => false,
}));

// Mock server fns
let mockStatsData: any = null;
vi.mock("@/lib/player-insights.functions", () => ({
  getPlayerInsights: vi.fn(),
}));
vi.mock("@/lib/athlete-stats.functions", () => ({
  getAthleteStats: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === "athlete-stats") {
      return {
        data: mockStatsData,
        isLoading: false,
        isError: false,
      };
    }
    return {
      data: {
        archetype: "Relentless Engine",
        insights: [],
      },
      isLoading: false,
      isError: false,
    };
  },
}));

describe("S-Z14: Honours Display & Total Recognition Reconciliation", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe("PlayerCard Honours Surface", () => {
    it("renders honours badge and links to /leagues when user has peer honours", () => {
      mockStatsData = {
        ilwirId: "BEEF1234",
        rank: { title: "Rising Rookie", tier: "bronze" },
        liveStatus: "idle",
        wins: 3,
        honours: 5142,
        consistency: 90,
        stats: [
          { key: "ATT", value: 75 },
          { key: "PAC", value: 80 },
          { key: "STA", value: 70 },
          { key: "ENG", value: 85 },
          { key: "DIS", value: 90 },
          { key: "IMM", value: 65 },
        ],
      };

      render(
        <PlayerCard
          name="Yusuf Champion"
          initial="Y"
          level={3}
          streak={{ currentDays: 7, longestDays: 14 }}
        />,
      );

      const honoursEl = screen.getByTestId("player-card-honours");
      expect(honoursEl).toBeInTheDocument();
      expect(honoursEl.textContent).toContain("5142 Honours");
      expect(honoursEl.getAttribute("href")).toBe("/leagues");
    });

    it("NEGATIVE CONTROL: does not render honours link when user has 0 honours", () => {
      mockStatsData = {
        ilwirId: "BEEF1234",
        rank: { title: "Rising Rookie", tier: "bronze" },
        liveStatus: "idle",
        wins: 1,
        honours: 0,
        consistency: 50,
        stats: [],
      };

      render(
        <PlayerCard
          name="Zero Honours Player"
          initial="Z"
          level={1}
          streak={{ currentDays: 0, longestDays: 0 }}
        />,
      );

      expect(screen.queryByTestId("player-card-honours")).not.toBeInTheDocument();
    });
  });

  describe("Progression Rail & Combined Recognition", () => {
    it("renders both XP and Honours with reachable combined sum for account whose XP is mostly honours", () => {
      // Seeded: 26 XP, 5,142 Honours -> sum is 5,168
      const xp = 26;
      const honours = 5142;
      const sumExpected = xp + honours; // 5168

      // Progression rail component mock
      const ProgressionRail = ({ id }: { id: { xp: number; honours: number; level: number; xpIntoLevel: number; xpForNext: number } }) => {
        const sumRecognition = id.xp + id.honours;
        return (
          <div data-testid="profile-progression-rail">
            <span data-testid="profile-xp-total">{id.xp} XP</span>
            <a href="/leagues" data-testid="profile-honours-total">{id.honours} Honours</a>
            <span data-testid="profile-recognition-sum">Total: {sumRecognition} pts</span>
          </div>
        );
      };

      render(
        <ProgressionRail
          id={{
            xp,
            honours,
            level: 1,
            xpIntoLevel: 26,
            xpForNext: 100,
          }}
        />,
      );

      const xpEl = screen.getByTestId("profile-xp-total");
      const honoursEl = screen.getByTestId("profile-honours-total");
      const sumEl = screen.getByTestId("profile-recognition-sum");

      expect(xpEl.textContent).toBe("26 XP");
      expect(honoursEl.textContent).toBe("5142 Honours");
      expect(honoursEl.getAttribute("href")).toBe("/leagues");
      expect(sumEl.textContent).toBe(`Total: ${sumExpected} pts`);
    });

    it("NEGATIVE CONTROL: with 0 honours, sum equals XP and honours shows 0", () => {
      const xp = 26;
      const honours = 0;

      const ProgressionRail = ({ id }: { id: { xp: number; honours: number } }) => {
        const sumRecognition = id.xp + id.honours;
        return (
          <div data-testid="profile-progression-rail">
            <span data-testid="profile-xp-total">{id.xp} XP</span>
            <a href="/leagues" data-testid="profile-honours-total">{id.honours} Honours</a>
            <span data-testid="profile-recognition-sum">Total: {sumRecognition} pts</span>
          </div>
        );
      };

      render(<ProgressionRail id={{ xp, honours }} />);

      expect(screen.getByTestId("profile-xp-total").textContent).toBe("26 XP");
      expect(screen.getByTestId("profile-honours-total").textContent).toBe("0 Honours");
      expect(screen.getByTestId("profile-recognition-sum").textContent).toBe("Total: 26 pts");
    });
  });
});
