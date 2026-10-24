import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertMayCreateLeagueWith, assertMayCreateSeasonWith } from "@/lib/leagues/lifecycle-create.server";

const ROOT = process.cwd();

function clients(args: {
  roles?: string[];
  profile?: { can_organize?: boolean } | null;
  league?: { id: string; organizer_id: string | null; organizer_user_id: string | null } | null;
  roleError?: boolean;
} = {}) {
  const calls: string[] = [];
  const supabase = {
    async rpc(_name: string, input: { _role: string }) {
      calls.push(input._role);
      return { data: args.roles?.includes(input._role) ?? false, error: args.roleError ? { message: "unavailable" } : null };
    },
  };
  const admin = {
    from(table: string) {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: table === "leagues" ? (args.league ?? null) : (args.profile ?? null), error: null }),
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve({ count: 0, error: null }).then(resolve, reject),
      };
      return q;
    },
  };
  return { supabase, admin, calls };
}

describe("league lifecycle create authorization", () => {
  it("allows an approved organizer through the existing create paths", async () => {
    const { supabase, admin } = clients({ profile: { can_organize: true } });
    await expect(assertMayCreateLeagueWith(supabase, admin, "organizer-1")).resolves.toBeUndefined();
  });

  it("allows competition staff even without organizer profile capability", async () => {
    const { supabase, admin, calls } = clients({ roles: ["tournament_manager"] });
    await expect(assertMayCreateLeagueWith(supabase, admin, "staff-1")).resolves.toBeUndefined();
    expect(calls).toEqual(["admin", "super_admin", "tournament_manager"]);
  });

  it("refuses ordinary users and role-check failures fail closed", async () => {
    const ordinary = clients({ profile: { can_organize: false } });
    await expect(assertMayCreateLeagueWith(ordinary.supabase, ordinary.admin, "user-1"))
      .rejects.toThrow(/approved ILWIR Organizer/);
    const unavailable = clients({ roleError: true });
    await expect(assertMayCreateLeagueWith(unavailable.supabase, unavailable.admin, "user-2"))
      .rejects.toThrow(/Could not verify your competition access/);
  });

  it("allows the league owner or competition staff to create a season and refuses other users", async () => {
    const owner = clients({ league: { id: "league-1", organizer_id: "owner-1", organizer_user_id: null } });
    await expect(assertMayCreateSeasonWith(owner.supabase, owner.admin, "owner-1", "league-1"))
      .resolves.toBeUndefined();
    expect(owner.calls).toEqual([]);

    const staff = clients({
      roles: ["tournament_manager"],
      league: { id: "league-1", organizer_id: "owner-1", organizer_user_id: null },
    });
    await expect(assertMayCreateSeasonWith(staff.supabase, staff.admin, "staff-1", "league-1"))
      .resolves.toBeUndefined();

    const ordinary = clients({
      league: { id: "league-1", organizer_id: "owner-1", organizer_user_id: null },
    });
    await expect(assertMayCreateSeasonWith(ordinary.supabase, ordinary.admin, "user-1", "league-1"))
      .rejects.toThrow(/league organizer or competition staff/);
  });

  it("keeps all four user-facing create handlers on the shared audited RPC wrappers", () => {
    const team = readFileSync(`${ROOT}/src/lib/leagues.functions.ts`, "utf8");
    const flex = readFileSync(`${ROOT}/src/lib/flex-leagues.functions.ts`, "utf8");
    expect(team).toMatch(/export const createLeague[\s\S]*?assertMayCreateLeague[\s\S]*?createLeagueWithLifecycleAudit/);
    expect(team).toMatch(/export const createSeason[\s\S]*?assertMayCreateSeason[\s\S]*?createSeasonWithLifecycleAudit/);
    expect(flex).toMatch(/export const createFlexLeague[\s\S]*?assertMayCreateLeague[\s\S]*?createLeagueWithLifecycleAudit/);
    expect(flex).toMatch(/export const createFlexSeason[\s\S]*?assertMayCreateSeason[\s\S]*?createSeasonWithLifecycleAudit/);
  });
});
