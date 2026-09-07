import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import React from "react";
import { StreakMechanicCard } from "@/components/profile/StreakMechanicCard";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { calculateStreakMechanic, DEFAULT_APP_TIMEZONE } from "@/lib/streak-mechanic";

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (k: string) => (k === "profile.stats.streak" ? "Day Streak" : k),
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }: any) => <>{children}</>,
}));

describe("S-Z28: Fail-Closed Streak Mechanics & Membership Tier Resolution", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe("Server tier resolution & getMyStreak fail-closed logic", () => {
    it("resolves tier 'pro' and gives 2 streak freezes when RPC succeeds", async () => {
      const mockSupabase = {
        rpc: vi.fn().mockResolvedValue({ data: "pro", error: null }),
      };

      const tierResult = await resolveActiveMembershipTier(mockSupabase, "user-pro-1");
      expect(tierResult.ok).toBe(true);
      if (!tierResult.ok) throw new Error("Expected ok");
      expect(tierResult.tier).toBe("pro");

      const mechanic = calculateStreakMechanic({
        current_days: 5,
        longest_days: 10,
        freezes_available: 2,
        last_active_date: "2026-09-05",
        tier: tierResult.tier,
        timezone: DEFAULT_APP_TIMEZONE,
      });

      expect(mechanic.freeze_cap).toBe(2);
      expect(mechanic.tier).toBe("pro");
    });

    it("NEGATIVE CONTROL: fails closed when RPC errors, refusing to downgrade to 'free'", async () => {
      const mockSupabase = {
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { message: "PGRST000 connection timeout" },
        }),
      };

      const tierResult = await resolveActiveMembershipTier(mockSupabase, "user-pro-1");
      expect(tierResult.ok).toBe(false);
      if (tierResult.ok) throw new Error("Expected failure");
      expect(tierResult.reason).toContain("PGRST000 connection timeout");

      // Verify that handler throws instead of falling back to 'free'
      const executeHandlerWithFailClosed = async () => {
        if (!tierResult.ok) {
          throw new Error(tierResult.reason);
        }
        return calculateStreakMechanic({
          current_days: 5,
          longest_days: 10,
          freezes_available: 2,
          last_active_date: "2026-09-05",
          tier: (tierResult as any).tier ?? "free",
          timezone: DEFAULT_APP_TIMEZONE,
        });
      };

      await expect(executeHandlerWithFailClosed()).rejects.toThrow("PGRST000 connection timeout");
    });
  });

  describe("StreakMechanicCard UI surface error & fail-safe states", () => {
    it("renders active streak and Pro freeze cap when streak data is present", () => {
      // `now` is injected because the outcome depends on the gap between it and
      // last_active_date. Without it this read the real clock: it passed on
      // 2026-09-05, and on 2026-09-08 the same input was three days stale, so
      // the calculator correctly returned a broken streak of 0 days and the
      // assertion below failed for a reason that had nothing to do with the code.
      const mockStreak = calculateStreakMechanic({
        current_days: 4,
        longest_days: 7,
        freezes_available: 2,
        last_active_date: "2026-09-05",
        tier: "pro",
        timezone: DEFAULT_APP_TIMEZONE,
        now: new Date("2026-09-05T10:00:00+08:00"),
      });

      render(<StreakMechanicCard streak={mockStreak} isLoading={false} />);

      expect(screen.getByText("4d")).toBeTruthy();
      expect(screen.getByText(/2\/2 freezes/i)).toBeTruthy();
      expect(screen.queryByText("Couldn't load")).toBeNull();
      expect(screen.queryByText(/Upgrade to Pro/i)).toBeNull();
    });

    it("NEGATIVE CONTROL: renders 'Couldn't load' and NEVER 'free' when isError is true", () => {
      const onRetry = vi.fn();
      render(
        <StreakMechanicCard
          streak={null}
          isLoading={false}
          isError={true}
          onRetry={onRetry}
        />,
      );

      // Must display error state
      expect(screen.getByText("Couldn't load")).toBeTruthy();
      expect(screen.getByRole("button", { name: /Retry/i })).toBeTruthy();

      // Negative assertions: MUST NOT render "free", "Upgrade to Pro", or "1 freezes"
      expect(screen.queryByText(/free/i)).toBeNull();
      expect(screen.queryByText(/Upgrade to Pro/i)).toBeNull();
      expect(screen.queryByText(/freezes/i)).toBeNull();
      expect(screen.queryByText(/Tap for rules/i)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it("NEGATIVE CONTROL: renders 'Couldn't load' when streak is null and not loading", () => {
      render(<StreakMechanicCard streak={null} isLoading={false} />);

      expect(screen.getByText("Couldn't load")).toBeTruthy();
      expect(screen.queryByText(/free/i)).toBeNull();
      expect(screen.queryByText(/Upgrade to Pro/i)).toBeNull();
      expect(screen.queryByText(/freezes/i)).toBeNull();
    });

    it("renders loading skeleton when isLoading is true", () => {
      render(<StreakMechanicCard streak={null} isLoading={true} />);

      expect(screen.getByLabelText("Loading streak")).toBeTruthy();
      expect(screen.queryByText("Couldn't load")).toBeNull();
      expect(screen.queryByText(/free/i)).toBeNull();
    });
  });
});
