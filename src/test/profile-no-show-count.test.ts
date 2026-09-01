import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});

describe("FR-E73 — Profile attendance no-show derivation", () => {
  it("computes no_show count via SECURITY DEFINER RPC and tags recent_sessions with status no_show", async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ participant_id: "part-2" }],
      error: null,
    });

    const mockFrom = vi.fn((table: string) => {
      if (table === "session_participants") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: "part-1",
                      status: "attended",
                      session: {
                        id: "sess-1",
                        title: "Session 1",
                        start_at: "2026-08-10T10:00:00Z",
                        end_at: "2026-08-10T12:00:00Z",
                        venue_name: "Venue A",
                        sports: { name: "Badminton" },
                      },
                    },
                    {
                      id: "part-2",
                      status: "joined",
                      session: {
                        id: "sess-2",
                        title: "Session 2",
                        start_at: "2026-08-12T10:00:00Z",
                        end_at: "2026-08-12T12:00:00Z",
                        venue_name: "Venue B",
                        sports: { name: "Badminton" },
                      },
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "sessions") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "user_achievements") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "xp_events") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              gte: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const { getFullProfile } = await import("@/lib/profile-full.functions");

    const context = {
      supabase: { from: mockFrom, rpc: rpcMock },
      userId: "viewer-non-host",
    };

    const res = await (getFullProfile as any)({
      data: { userId: "11111111-1111-1111-1111-111111111111" },
      context,
    });

    expect(rpcMock).toHaveBeenCalledWith("get_user_no_show_participant_ids", {
      _participant_ids: ["part-1", "part-2"],
    });
    expect(res.attendance.attended).toBe(1);
    expect(res.attendance.no_show).toBe(1);
    expect(res.attendance.rate).toBe(50); // 1 / (1 + 1) * 100
    expect(res.recent_sessions).toHaveLength(2);

    const missedSession = res.recent_sessions.find((s: any) => s.id === "sess-2");
    expect(missedSession?.status).toBe("no_show");
  });

  it("captures query error and throws when participant query fails", async () => {
    const mockFrom = vi.fn((table: string) => {
      if (table === "session_participants") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({
                  data: null,
                  error: { message: "database connection timeout" },
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
            gte: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        }),
      };
    });

    const { getFullProfile } = await import("@/lib/profile-full.functions");

    const context = {
      supabase: { from: mockFrom, rpc: vi.fn() },
      userId: "viewer-1",
    };

    await expect(
      (getFullProfile as any)({
        data: { userId: "11111111-1111-1111-1111-111111111111" },
        context,
      }),
    ).rejects.toThrow(/Failed to load session participation/i);
  });
});

