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

import { registerForLeagueSeason } from "@/lib/leagues.functions";
import { expectedConductHash } from "@/lib/league-conduct";

describe("T209 — Server-side roster rules enforcement (FR-050 / US13)", () => {
  it("rejects an illegal roster of 25 football players without client involvement", async () => {
    // 24 player_ids + 1 captain = 25 players (max is 23 for football)
    const illegalPlayerIds = Array.from({ length: 24 }, (_, i) => `player-uuid-${i + 1}`);

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: "11111111-1111-1111-1111-111111111111",
                    league_id: "22222222-2222-2222-2222-222222222222",
                    status: "open",
                    entry_fee_cents: 0,
                    max_teams: 16,
                    leagues: { sport: "football" },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }),
      rpc: vi.fn().mockResolvedValue({ data: "free" }),
    };

    // Invoke server function handler directly with context
    await expect(
      (registerForLeagueSeason as any)({
        data: {
          season_id: "11111111-1111-1111-1111-111111111111",
          team_name: "Illegal Squad FC",
          conduct_version_hash: await expectedConductHash(null),
          player_ids: illegalPlayerIds,
          payment_method: "free",
        },
        context: {
          supabase: mockSupabase,
          userId: "captain-user-1",
        },
      }),
    ).rejects.toThrow(/Football allows at most 23 players/);
  });

  it("rejects an insufficient roster of 5 football players without client involvement", async () => {
    // 4 player_ids + 1 captain = 5 players (min is 11 for football)
    const insufficientPlayerIds = Array.from({ length: 4 }, (_, i) => `player-uuid-${i + 1}`);

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: "11111111-1111-1111-1111-111111111111",
                    league_id: "22222222-2222-2222-2222-222222222222",
                    status: "open",
                    entry_fee_cents: 0,
                    max_teams: 16,
                    leagues: { sport: "football" },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }),
      rpc: vi.fn().mockResolvedValue({ data: "free" }),
    };

    await expect(
      (registerForLeagueSeason as any)({
        data: {
          season_id: "11111111-1111-1111-1111-111111111111",
          team_name: "Too Small FC",
          conduct_version_hash: await expectedConductHash(null),
          player_ids: insufficientPlayerIds,
          payment_method: "free",
        },
        context: {
          supabase: mockSupabase,
          userId: "captain-user-1",
        },
      }),
    ).rejects.toThrow(/Football requires at least 11 players/);
  });
});
