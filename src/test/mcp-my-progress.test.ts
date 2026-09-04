import { describe, expect, it, vi } from "vitest";
import getMyProgressTool from "@/lib/mcp/tools/get-my-progress";
import * as adminModule from "@/lib/mcp/tools/_admin";

describe("MCP get_my_progress tool", () => {
  it("rejects unauthenticated caller", async () => {
    const ctx = {
      isAuthenticated: () => false,
      getToken: () => "",
      getUserId: () => null,
    } as any;

    const res: any = await getMyProgressTool.handler({}, ctx);
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe("unauthenticated");
  });

  it("sums amount from xp_events and sets tier, verified, streaks, and achievements", async () => {
    const mockFrom = vi.fn((table: string) => {
      if (table === "xp_events") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({
                data: [{ amount: 120 }, { amount: 80 }, { amount: 50 }],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { display_tier: "pro", is_verified: true },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "user_streaks") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [{ kind: "weekly_sessions", current_streak: 3, longest_streak: 5 }],
              error: null,
            }),
          }),
        };
      }
      if (table === "user_achievements") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({
                data: [{ achievement_id: "first_win", unlocked_at: "2026-08-01T00:00:00Z" }],
                error: null,
              }),
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const mockRpc = vi.fn().mockResolvedValue({ data: "pro", error: null });
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({
      from: mockFrom,
      rpc: mockRpc,
    } as any);

    const ctx = {
      isAuthenticated: () => true,
      getToken: () => "valid-token",
      getUserId: () => "user-123",
    } as any;

    const res: any = await getMyProgressTool.handler({}, ctx);
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent?.xp_total).toBe(250);
    expect(res.structuredContent?.tier).toBe("pro");
    expect(res.structuredContent?.verified).toBe(true);
    expect(res.structuredContent?.streaks).toHaveLength(1);
    expect(res.structuredContent?.achievements).toHaveLength(1);
    expect(res.structuredContent?.next_action).toBe("Host a session this week to lift your tier.");
  });

  it("returns zero-XP next action string when total is exactly 0", async () => {
    const mockFrom = vi.fn((table: string) => {
      if (table === "xp_events") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({
                data: [],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { display_tier: "free", is_verified: false },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "user_streaks") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [],
              error: null,
            }),
          }),
        };
      }
      if (table === "user_achievements") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({
                data: [],
                error: null,
              }),
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const mockRpc = vi.fn().mockResolvedValue({ data: "free", error: null });
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({
      from: mockFrom,
      rpc: mockRpc,
    } as any);

    const ctx = {
      isAuthenticated: () => true,
      getToken: () => "valid-token",
      getUserId: () => "user-new",
    } as any;

    const res: any = await getMyProgressTool.handler({}, ctx);
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent?.xp_total).toBe(0);
    expect(res.structuredContent?.next_action).toBe("Join or host your first session to earn XP.");
  });

  it("fails honestly and returns error result when xp_events query fails", async () => {
    const mockFrom = vi.fn((table: string) => {
      if (table === "xp_events") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({
                data: null,
                error: { message: "column xp_events.xp does not exist" },
              }),
            }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      };
    });

    const mockRpc = vi.fn().mockResolvedValue({ data: "pro", error: null });
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({
      from: mockFrom,
      rpc: mockRpc,
    } as any);

    const ctx = {
      isAuthenticated: () => true,
      getToken: () => "valid-token",
      getUserId: () => "user-err",
    } as any;

    const res: any = await getMyProgressTool.handler({}, ctx);
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe("query_failed");
    expect(res.structuredContent?.error?.message).toContain("Failed to load XP progress");
    expect(res.structuredContent?.xp_total).toBeUndefined();
  });
});
