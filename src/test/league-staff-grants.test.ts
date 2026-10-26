/**
 * Spec 024 T038 (US6) — league staff grants: pure rules plus a mocked RPC.
 *
 * FR-024: a grant covers exactly one league and can be revoked.
 * FR-025: league staff never receive `admin` or an ILWIR-only action.
 * SC-005: a grant for L1 does not open L2; revoked and expired grants are denied.
 */
import { describe, expect, it, vi } from "vitest";
import {
  authorizeLeagueAction,
  grantableStages,
  grantLeagueStaff,
  listLeagueStaffGrants,
  revokeLeagueStaff,
  validateGrantInput,
  validateRevokeReason,
  type StaffRpcClient,
} from "@/lib/leagues/staff-grants";
import type { LeagueStaffGrant } from "@/lib/leagues/staff-stages";

const L1 = "11111111-1111-4111-8111-111111111111";
const L2 = "22222222-2222-4222-8222-222222222222";
const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NOW = new Date("2026-10-26T12:00:00Z");

function grantFor(overrides: Partial<LeagueStaffGrant> = {}): LeagueStaffGrant {
  return {
    league_id: L1,
    stages: ["setup", "teams"],
    expires_at: null,
    revoked_at: null,
    ...overrides,
  };
}

function mockRpc(data: unknown = null, error: { message: string } | null = null) {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => ({ data, error }));
  return { rpc: rpc as unknown as StaffRpcClient["rpc"], spy: rpc };
}

describe("T038 a grant is scoped to one league (FR-024, SC-005)", () => {
  it("a grant for L1 does not open L2", () => {
    const grants = [grantFor({ league_id: L1 })];
    expect(authorizeLeagueAction({ kind: "stage", stage: "setup" }, grants, L1, NOW).ok).toBe(true);
    expect(authorizeLeagueAction({ kind: "stage", stage: "setup" }, grants, L2, NOW)).toEqual({
      ok: false,
      reason: "no_grant_for_stage",
    });
  });

  it("a grant for L1 does not carry its stages to L2 even when the league id is swapped", () => {
    const grants = [grantFor({ league_id: L1, stages: ["fixtures"] })];
    expect(authorizeLeagueAction({ kind: "stage", stage: "fixtures" }, grants, L2, NOW).ok).toBe(false);
  });
});

describe("T038 admin is never grantable (FR-025)", () => {
  it("the grantable list has the seven league stages and no admin", () => {
    expect(grantableStages()).toEqual(["setup", "teams", "fixtures", "results", "disputes", "media", "close"]);
    expect(grantableStages()).not.toContain("admin");
  });

  it("validateGrantInput refuses admin without a request", () => {
    const result = validateGrantInput({ leagueId: L1, userId: USER, stages: ["setup", "admin"] }, NOW);
    expect(result).toEqual({ ok: false, error: "stage_not_grantable", stage: "admin" });
  });

  it("the grant function never calls the RPC for an admin stage", async () => {
    const { rpc, spy } = mockRpc("should-not-be-used");
    const result = await grantLeagueStaff(rpc, { leagueId: L1, userId: USER, stages: ["admin"] }, NOW);
    expect(result.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("T038 ILWIR-only actions are refused for league staff (FR-025)", () => {
  const ilwirOnly = ["create_competition", "change_flag", "grant_role", "grant_league_staff", "set_tiebreak_version"] as const;

  it.each(ilwirOnly)("%s is refused even with every stage granted", (action) => {
    const everything = [grantFor({ stages: grantableStages() as string[] })];
    expect(authorizeLeagueAction({ kind: "ilwir", action }, everything, L1, NOW)).toEqual({
      ok: false,
      reason: "ilwir_only",
    });
  });
});

describe("T038 revoked and expired grants are denied (FR-024)", () => {
  it("a revoked grant is denied", () => {
    const grants = [grantFor({ revoked_at: "2026-10-20T00:00:00Z" })];
    expect(authorizeLeagueAction({ kind: "stage", stage: "setup" }, grants, L1, NOW).ok).toBe(false);
  });

  it("an expired grant is denied", () => {
    const grants = [grantFor({ expires_at: "2026-10-25T00:00:00Z" })];
    expect(authorizeLeagueAction({ kind: "stage", stage: "setup" }, grants, L1, NOW).ok).toBe(false);
  });

  it("a grant with a future expiry is allowed", () => {
    const grants = [grantFor({ expires_at: "2026-11-30T00:00:00Z" })];
    expect(authorizeLeagueAction({ kind: "stage", stage: "setup" }, grants, L1, NOW).ok).toBe(true);
  });

  it("a stage outside the grant is refused with a clear reason", () => {
    const grants = [grantFor({ stages: ["setup"] })];
    expect(authorizeLeagueAction({ kind: "stage", stage: "close" }, grants, L1, NOW)).toEqual({
      ok: false,
      reason: "no_grant_for_stage",
    });
  });
});

describe("T038 validateGrantInput", () => {
  it("accepts a plain grant and normalises duplicate stages", () => {
    const result = validateGrantInput({ leagueId: L1, userId: USER, stages: ["teams", "setup", "teams"] }, NOW);
    expect(result).toEqual({ ok: true, stages: ["setup", "teams"], expiresAt: null });
  });

  it("refuses an empty stage list", () => {
    expect(validateGrantInput({ leagueId: L1, userId: USER, stages: [] }, NOW)).toEqual({
      ok: false,
      error: "stage_required",
    });
  });

  it("refuses an expiry that is not in the future", () => {
    expect(
      validateGrantInput({ leagueId: L1, userId: USER, stages: ["setup"], expiresAt: "2026-10-26T11:00:00Z" }, NOW),
    ).toEqual({ ok: false, error: "expiry_not_in_future" });
  });

  it("refuses an unparseable expiry (fail closed)", () => {
    expect(validateGrantInput({ leagueId: L1, userId: USER, stages: ["setup"], expiresAt: "soon" }, NOW)).toEqual({
      ok: false,
      error: "expiry_invalid",
    });
  });
});

describe("T038 revoke reason and RPC calls", () => {
  it("a reason under 8 characters is refused", () => {
    expect(validateRevokeReason("short")).toEqual({ ok: false, error: "reason_too_short" });
    expect(validateRevokeReason("       ")).toEqual({ ok: false, error: "reason_too_short" });
  });

  it("a reason of 8 characters is accepted and trimmed", () => {
    expect(validateRevokeReason("  12345678  ")).toEqual({ ok: true, reason: "12345678" });
  });

  it("revoke with a short reason does not call the RPC", async () => {
    const { rpc, spy } = mockRpc(null);
    const result = await revokeLeagueStaff(rpc, "grant-1", "short");
    expect(result.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("grant calls grant_league_staff with the agreed argument names", async () => {
    const { rpc, spy } = mockRpc("grant-id-1");
    const result = await grantLeagueStaff(rpc, { leagueId: L1, userId: USER, stages: ["setup"] }, NOW);
    expect(result).toEqual({ ok: true, grantId: "grant-id-1" });
    expect(spy).toHaveBeenCalledWith("grant_league_staff", {
      p_league_id: L1,
      p_user_id: USER,
      p_stages: ["setup"],
      p_expires_at: null,
    });
  });

  it("a server refusal is passed through as a failure, not a success", async () => {
    const { rpc } = mockRpc(null, { message: "forbidden" });
    const result = await grantLeagueStaff(rpc, { leagueId: L1, userId: USER, stages: ["setup"] }, NOW);
    expect(result).toEqual({ ok: false, error: "forbidden" });
  });

  it("revoke calls revoke_league_staff with the grant id and the trimmed reason", async () => {
    const { rpc, spy } = mockRpc(null);
    const result = await revokeLeagueStaff(rpc, "grant-1", " Stepped down ");
    expect(result.ok).toBe(true);
    expect(spy).toHaveBeenCalledWith("revoke_league_staff", { p_grant_id: "grant-1", p_reason: "Stepped down" });
  });

  it("listLeagueStaffGrants reads the admin list for one league", async () => {
    const { rpc, spy } = mockRpc([{ id: "g1", league_id: L1, user_id: USER, stages: ["setup"], expires_at: null, revoked_at: null }]);
    const result = await listLeagueStaffGrants(rpc, L1);
    expect(spy).toHaveBeenCalledWith("list_league_staff_grants", { p_league_id: L1 });
    expect(result.ok && result.grants[0].id).toBe("g1");
  });
});
