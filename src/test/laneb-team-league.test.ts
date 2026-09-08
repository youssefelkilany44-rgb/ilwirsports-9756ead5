/**
 * LANE B — Team League: roster guards, journey, admin policy gates.
 */
import { describe, it, expect } from "vitest";
import {
  checkRoster,
  teamNext,
  TEAM_ADMIN_POLICY,
  canSafeDelete,
  canToggleRegistration,
} from "@/lib/team-league";

const P = (id: string, eligible = true) => ({ user_id: id, display_name: id, eligible });

describe("roster validation", () => {
  it("accepts a clean roster inside min/max", () => {
    expect(checkRoster([P("a"), P("b"), P("c")], { min: 2, max: 5 }).ok).toBe(true);
  });
  it("refuses under-min and over-max rosters", () => {
    expect(checkRoster([P("a")], { min: 2, max: 5 }).ok).toBe(false);
    expect(
      checkRoster([P("a"), P("b"), P("c"), P("d"), P("e"), P("f")], { min: 2, max: 5 }).ok,
    ).toBe(false);
  });
  it("duplicate-player protection: one user, one team", () => {
    const c = checkRoster([P("same"), P("SAME "), P("other")], { min: 2, max: 5 });
    expect(c.ok).toBe(false);
    expect(c.errors.join(" ")).toMatch(/duplicate/i);
  });
  it("ineligible players are named, not silently dropped", () => {
    const c = checkRoster([P("a"), P("b", false)], { min: 2, max: 5 });
    expect(c.ok).toBe(false);
    expect(c.errors.join(" ")).toContain("b");
  });
});

describe("team journey", () => {
  it("draft → approval → paid → confirmed → fixtures → in_play → playoffs → champion → archived", () => {
    let s = teamNext("draft", "submit_for_approval");
    s = teamNext(s!, "approve");
    s = teamNext(s!, "fee_accepted");
    s = teamNext(s!, "payment_confirmed");
    s = teamNext(s!, "fixtures_released");
    s = teamNext(s!, "season_started");
    // Match sheets, disputes and forfeits keep the season in play.
    s = teamNext(s!, "match_sheet_submitted");
    s = teamNext(s!, "dispute_raised");
    s = teamNext(s!, "dispute_resolved");
    s = teamNext(s!, "forfeit_recorded");
    s = teamNext(s!, "playoffs_ready");
    s = teamNext(s!, "champion_decided");
    s = teamNext(s!, "archive");
    expect(s).toBe("archived");
  });
  it("rejected teams may resubmit; failed payment returns to approved", () => {
    expect(teamNext("pending_approval", "reject")).toBe("rejected");
    expect(teamNext("rejected", "resubmit")).toBe("pending_approval");
    expect(teamNext("payment_pending", "payment_failed")).toBe("approved");
    expect(teamNext("payment_pending", "payment_expired")).toBe("approved");
  });
  it("illegal transitions return null", () => {
    expect(teamNext("draft", "approve")).toBeNull();
  });
});

describe("admin policy", () => {
  it("safe-delete refuses when paid entries exist", () => {
    expect(canSafeDelete(3).ok).toBe(false);
    expect(canSafeDelete(0).ok).toBe(true);
  });
  it("pause/reopen refuses once the season started", () => {
    expect(canToggleRegistration(true).ok).toBe(false);
    expect(canToggleRegistration(false).ok).toBe(true);
  });
  it("destructive ops carry confirmations; fixtures regeneration is guarded", () => {
    expect(TEAM_ADMIN_POLICY.cancel_season.confirm).toBe("cancel");
    expect(TEAM_ADMIN_POLICY.archive_season.confirm).toBe("archive");
    expect(TEAM_ADMIN_POLICY.safe_delete.confirm).toBe("safe_delete");
    expect(TEAM_ADMIN_POLICY.designed_refund.confirm).toBe("designed_refund");
    expect(TEAM_ADMIN_POLICY.regenerate_fixtures.reversible).toBe(false);
  });
});
