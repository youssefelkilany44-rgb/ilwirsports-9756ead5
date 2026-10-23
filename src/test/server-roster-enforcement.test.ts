import { describe, expect, it, vi } from "vitest";

// Registration writes through the service client's `register_league_team` RPC
// (leagues.functions, since a809e5c74). Stub it so the compliant-roster case
// reaches the success path instead of the real admin client's env check.
const registerRpc = vi.hoisted(() =>
  vi.fn(async () => ({ data: { id: "team-123", status: "confirmed", featured: false }, error: null })),
);
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: registerRpc } }));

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
import { validateRosterSize } from "@/lib/roster-rules";
import { expectedConductHash } from "@/lib/league-conduct";


describe("T208 / T209 — Server-side roster enforcement (FR-050)", () => {
  it("exports validateRosterSize and validates per-sport boundaries", () => {
    // Football: min 11, max 23
    expect(validateRosterSize("football", 10)).toContain("requires at least 11 players");
    expect(validateRosterSize("football", 11)).toBeNull();
    expect(validateRosterSize("football", 23)).toBeNull();
    expect(validateRosterSize("football", 24)).toContain("allows at most 23 players");
    expect(validateRosterSize("football", 25)).toContain("allows at most 23 players");

    // Futsal: min 5, max 14
    expect(validateRosterSize("futsal", 4)).toContain("requires at least 5 players");
    expect(validateRosterSize("futsal", 5)).toBeNull();
    expect(validateRosterSize("futsal", 14)).toBeNull();
    expect(validateRosterSize("futsal", 15)).toContain("allows at most 14 players");

    // Basketball: min 5, max 15
    expect(validateRosterSize("basketball", 4)).toContain("requires at least 5 players");
    expect(validateRosterSize("basketball", 5)).toBeNull();
    expect(validateRosterSize("basketball", 15)).toBeNull();
    expect(validateRosterSize("basketball", 16)).toContain("allows at most 15 players");
  });

  it("rejects 25 football players server-side without client involvement", async () => {
    const mockSeasonId = "00000000-0000-0000-0000-000000000001";
    const mockUserId = "11111111-1111-1111-1111-111111111111";

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: {
                id: mockSeasonId,
                league_id: "league-1",
                status: "open",
                entry_fee_cents: 0,
                max_teams: 10,
                leagues: { sport: "football" },
              },
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }),
      rpc: vi.fn().mockResolvedValue({ data: "free", error: null }),
    };

    // Construct 24 invited players + captain = 25 players (exceeds max 23 for football)
    const illegalPlayerIds = Array.from({ length: 24 }, (_, i) => "00000000-0000-0000-0000-" + String(i).padStart(12, "0"));

    await expect(
      (registerForLeagueSeason as any)({
        data: {
          season_id: mockSeasonId,
          team_name: "Illegal Mega Squad",
          conduct_version_hash: await expectedConductHash(null),
          player_ids: illegalPlayerIds,
        },
        context: {
          supabase: mockSupabase,
          userId: mockUserId,
        },
      }),
    ).rejects.toThrow(/Football allows at most 23 players/i);
  });

  it("rejects under-minimum roster server-side (e.g. 5 football players)", async () => {
    const mockSeasonId = "00000000-0000-0000-0000-000000000001";
    const mockUserId = "11111111-1111-1111-1111-111111111111";

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: {
                id: mockSeasonId,
                league_id: "league-1",
                status: "open",
                entry_fee_cents: 0,
                max_teams: 10,
                leagues: { sport: "football" },
              },
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }),
      rpc: vi.fn().mockResolvedValue({ data: "free", error: null }),
    };

    // 4 invited + 1 captain = 5 players (min is 11 for football)
    const underMinPlayerIds = ["00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002", "00000000-0000-0000-0000-000000000003", "00000000-0000-0000-0000-000000000004"];

    await expect(
      (registerForLeagueSeason as any)({
        data: {
          season_id: mockSeasonId,
          team_name: "Too Small Squad",
          conduct_version_hash: await expectedConductHash(null),
          player_ids: underMinPlayerIds,
        },
        context: {
          supabase: mockSupabase,
          userId: mockUserId,
        },
      }),
    ).rejects.toThrow(/Football requires at least 11 players/i);
  });

  it("accepts a compliant roster (e.g. 15 football players) server-side", async () => {
    const mockSeasonId = "00000000-0000-0000-0000-000000000001";
    const mockUserId = "11111111-1111-1111-1111-111111111111";

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: {
                id: mockSeasonId,
                league_id: "league-1",
                status: "open",
                entry_fee_cents: 0,
                max_teams: 10,
                leagues: { sport: "football" },
              },
              error: null,
            }),
          };
        }
        if (table === "league_teams") {
          return {
            insert: vi.fn().mockReturnThis(),
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            delete: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: {
                id: "team-123",
                status: "confirmed",
                featured: false,
              },
              error: null,
            }),
          };
        }
        if (table === "league_team_players") {
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }),
      rpc: vi.fn().mockResolvedValue({ data: "free", error: null }),
    };

    // 14 invited + 1 captain = 15 players (compliant with 11-23 range)
    const validPlayerIds = Array.from({ length: 14 }, (_, i) => "00000000-0000-0000-0000-" + String(i + 10).padStart(12, "0"));

    const res = await (registerForLeagueSeason as any)({
      data: {
        season_id: mockSeasonId,
        team_name: "Compliant Squad",
        conduct_version_hash: await expectedConductHash(null),
        player_ids: validPlayerIds,
      },
      context: {
        supabase: mockSupabase,
        userId: mockUserId,
      },
    });

    expect(res).toEqual(
      expect.objectContaining({
        team_id: "team-123",
        status: "confirmed",
      }),
    );
  });
});


