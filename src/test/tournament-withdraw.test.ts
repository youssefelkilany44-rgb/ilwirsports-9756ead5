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

describe("FR-E75 — Tournament team withdrawal bracket protection", () => {
  const testTeamId = "11111111-1111-1111-1111-111111111111";

  it("performs raw delete when no bracket matches exist yet", async () => {
    const deleteMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [{ id: testTeamId }], error: null }),
      }),
    });

    const mockFrom = vi.fn((table: string) => {
      if (table === "tournament_teams") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: testTeamId, tournament_id: "tourney-1", name: "Alpha Squad" },
                error: null,
              }),
            }),
          }),
          delete: deleteMock,
        };
      }
      if (table === "tournament_matches") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [],
              error: null,
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const { withdrawTeam } = await import("@/lib/tournaments.functions");
    const res = await (withdrawTeam as any)({
      data: { team_id: testTeamId },
      context: { supabase: { from: mockFrom }, userId: "user-cap" },
    });

    expect(res.ok).toBe(true);
    expect(res.deleted).toBe(true);
    expect(res.withdrawn).toBe(false);
    expect(deleteMock).toHaveBeenCalled();
  });

  it("fails honestly when pre-bracket delete mutates 0 rows (RLS unauthorized)", async () => {
    const deleteMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [], error: null }), // 0 rows mutated under RLS
      }),
    });

    const mockFrom = vi.fn((table: string) => {
      if (table === "tournament_teams") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: testTeamId, tournament_id: "tourney-1", name: "Alpha Squad" },
                error: null,
              }),
            }),
          }),
          delete: deleteMock,
        };
      }
      if (table === "tournament_matches") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [],
              error: null,
            }),
          }),
        };
      }
      return { select: vi.fn() };
    });

    const { withdrawTeam } = await import("@/lib/tournaments.functions");
    await expect(
      (withdrawTeam as any)({
        data: { team_id: testTeamId },
        context: { supabase: { from: mockFrom }, userId: "unauthorized-user" },
      }),
    ).rejects.toThrow(/Unauthorized or team not found/i);
  });

  it("refuses raw delete, marks team withdrawn, and advances opponent by bye when bracket exists", async () => {
    const deleteMock = vi.fn();
    const updateTeamMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [{ id: testTeamId }], error: null }),
      }),
    });
    const updateMatchMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [{ id: "match-semi-1" }], error: null }),
      }),
    });

    const mockFrom = vi.fn((table: string) => {
      if (table === "tournament_teams") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: testTeamId, tournament_id: "tourney-1", name: "Alpha Squad" },
                error: null,
              }),
            }),
          }),
          delete: deleteMock,
          update: updateTeamMock,
        };
      }
      if (table === "tournament_matches") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockImplementation((col: string, val: string) => {
              if (col === "id" && val === "match-final") {
                return {
                  single: vi.fn().mockResolvedValue({
                    data: { id: "match-final", home_team_id: null, away_team_id: null },
                    error: null,
                  }),
                };
              }
              return Promise.resolve({
                data: [
                  {
                    id: "match-semi-1",
                    round: 1,
                    bracket_slot: 0,
                    home_team_id: testTeamId,
                    away_team_id: "team-2",
                    home_club: "club-a",
                    away_club: "club-b",
                    completed_at: null,
                    next_match_id: "match-final",
                  },
                ],
                error: null,
              });
            }),
          }),
          update: updateMatchMock,
        };
      }
      return { select: vi.fn() };
    });

    const { withdrawTeam } = await import("@/lib/tournaments.functions");
    const res = await (withdrawTeam as any)({
      data: { team_id: testTeamId },
      context: { supabase: { from: mockFrom }, userId: "user-cap" },
    });

    expect(res.ok).toBe(true);
    expect(res.deleted).toBe(false);
    expect(res.withdrawn).toBe(true);
    expect(deleteMock).not.toHaveBeenCalled();
    expect(updateTeamMock).toHaveBeenCalledWith({ name: "Alpha Squad (Withdrawn)" });
    expect(updateMatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        home_score: 0,
        away_score: 1,
      }),
    );
  });

  it("fails honestly when match update mutates 0 rows (RLS unauthorized)", async () => {
    const updateTeamMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [{ id: testTeamId }], error: null }),
      }),
    });
    const updateMatchMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: [], error: null }), // 0 match rows mutated under RLS
      }),
    });

    const mockFrom = vi.fn((table: string) => {
      if (table === "tournament_teams") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: testTeamId, tournament_id: "tourney-1", name: "Alpha Squad" },
                error: null,
              }),
            }),
          }),
          update: updateTeamMock,
        };
      }
      if (table === "tournament_matches") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [
                {
                  id: "match-semi-1",
                  round: 1,
                  bracket_slot: 0,
                  home_team_id: testTeamId,
                  away_team_id: "team-2",
                  home_club: "club-a",
                  away_club: "club-b",
                  completed_at: null,
                  next_match_id: null,
                },
              ],
              error: null,
            }),
          }),
          update: updateMatchMock,
        };
      }
      return { select: vi.fn() };
    });

    const { withdrawTeam } = await import("@/lib/tournaments.functions");
    await expect(
      (withdrawTeam as any)({
        data: { team_id: testTeamId },
        context: { supabase: { from: mockFrom }, userId: "unauthorized-user" },
      }),
    ).rejects.toThrow(/Failed to update tournament match: unauthorized or match not found/i);
  });
});

