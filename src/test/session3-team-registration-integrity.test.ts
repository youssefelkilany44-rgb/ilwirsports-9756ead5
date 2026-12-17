import { describe, expect, it, vi } from "vitest";
const registerRpc = vi.hoisted(() =>
  vi.fn(async (_name, args) => ({
    data: {
      id: "team-1",
      status: args._team.amount_cents > 0 ? "pending_payment" : "confirmed",
      featured: true,
    },
    error: null,
  })),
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

vi.mock("@/lib/membership-perks", async () => {
  const actual = await vi.importActual<any>("@/lib/membership-perks");
  return {
    ...actual,
    resolveActiveMembershipTier: vi.fn(async () => ({ ok: true, tier: "elite" })),
  };
});

import { registerForLeagueSeason, startLeagueTeamCheckout } from "@/lib/leagues.functions";
import { expectedConductHash } from "@/lib/league-conduct";

const seasonId = "00000000-0000-0000-0000-000000000001";
const userId = "11111111-1111-1111-1111-111111111111";
const players = Array.from(
  { length: 10 },
  (_, i) => `00000000-0000-0000-0001-${String(i + 1).padStart(12, "0")}`,
);

function registrationClient(entryFeeCents = 10000, friends: string[] = players) {
  const insertRoster = vi.fn().mockResolvedValue({ error: null });
  const deleteTeamEqCaptain = vi.fn().mockResolvedValue({ error: null });
  const deleteTeamEqId = vi.fn(() => ({ eq: deleteTeamEqCaptain }));
  const teamSingle = vi.fn().mockResolvedValue({
    data: {
      id: "team-1",
      status: entryFeeCents > 0 ? "pending_payment" : "confirmed",
      featured: true,
    },
    error: null,
  });

  const supabase: any = {
    rpc: vi.fn().mockResolvedValue({ data: "elite", error: null }),
    from: vi.fn((table: string) => {
      if (table === "league_seasons") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: {
              id: seasonId,
              league_id: "league-1",
              status: "open",
              // Registration must be open as well as the season (57bec5490 gates on registration_open).
              registration_open: true,
              entry_fee_cents: entryFeeCents,
              max_teams: 16,
              leagues: { sport: "football" },
            },
            error: null,
          }),
        };
      }
      if (table === "league_teams") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          insert: vi.fn().mockReturnThis(),
          single: teamSingle,
          delete: vi.fn(() => ({ eq: deleteTeamEqId })),
        };
      }
      if (table === "league_team_players") {
        return { insert: insertRoster };
      }
      if (table === "friendships" || table === "club_members") {
        // Accepted friendships the captain sent; no received ones, no clubs.
        let column = "";
        const chain: any = {
          select: vi.fn((c: string) => { column = c; return chain; }),
          eq: vi.fn(() => chain),
          in: vi.fn(() => chain),
          then: (resolve: (v: unknown) => void) =>
            resolve({
              data: table === "friendships" && column === "addressee_id"
                ? friends.map((id) => ({ addressee_id: id }))
                : [],
              error: null,
            }),
        };
        return chain;
      }
      throw new Error(`Unexpected table ${table}`);
    }),
  };

  return { supabase, insertRoster };
}

describe("Session 3 team registration integrity", () => {
  it("refuses a rosterless registration instead of bypassing the minimum", async () => {
    const { supabase } = registrationClient(0);
    await expect(
      (registerForLeagueSeason as any)({
        data: {
          season_id: seasonId,
          team_name: "No Roster",
          payment_method: "free",
          conduct_version_hash: await expectedConductHash(null),
        },
        context: { supabase, userId },
      }),
    ).rejects.toThrow(/roster_required/);
  });

  it("refuses a roster that names a player the captain is not connected to", async () => {
    registerRpc.mockClear();
    const { supabase } = registrationClient(0, players.slice(0, 9));
    await expect(
      (registerForLeagueSeason as any)({
        data: {
          season_id: seasonId,
          team_name: "Strangers FC",
          payment_method: "free",
          player_ids: players,
          roster_size: 11,
          conduct_version_hash: await expectedConductHash(null),
        },
        context: { supabase, userId },
      }),
    ).rejects.toThrow(/roster_player_not_connected/);
    expect(registerRpc).not.toHaveBeenCalledWith("register_league_team", expect.anything());
  });

  it("keeps an Elite paid registration pending until the webhook confirms payment", async () => {
    const { supabase } = registrationClient(10000);
    const result = await (registerForLeagueSeason as any)({
      data: {
        season_id: seasonId,
        team_name: "Paid Elite Team",
        payment_method: "hitpay",
        player_ids: players,
        roster_size: 11,
        conduct_version_hash: await expectedConductHash(null),
      },
      context: { supabase, userId },
    });

    expect(result.status).toBe("pending_payment");
    expect(result.priority_slot).toBe(true);
    expect(registerRpc).toHaveBeenCalledWith(
      "register_league_team",
      expect.objectContaining({
        _team: expect.objectContaining({
          captain_user_id: userId,
          amount_cents: 7500,
          discount_pct: 25,
        }),
        _players: [userId, ...players],
      }),
    );
  });

  it("requires pending_payment before checkout can start", async () => {
    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table !== "league_teams") throw new Error(`Unexpected table ${table}`);
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: "team-1",
              name: "Withdrawn",
              season_id: seasonId,
              captain_user_id: userId,
              amount_cents: 5000,
              status: "withdrawn",
            },
          }),
        };
      }),
    };

    await expect(
      (startLeagueTeamCheckout as any)({
        data: { team_id: "team-1" },
        context: { supabase, userId },
      }),
    ).rejects.toThrow("entry_not_payable");
  });
});
