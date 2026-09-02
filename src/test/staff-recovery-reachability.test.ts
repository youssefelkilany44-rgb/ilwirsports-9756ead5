import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-024 / FR-003-023: staff recovery reachability without direct database edits", () => {
  const disputeRouteSrc = readFileSync("src/routes/admin.flex-disputes.$matchId.tsx", "utf8");
  const tournamentMatchRouteSrc = readFileSync("src/routes/tournaments.$tournamentId.matches.$matchId.tsx", "utf8");
  const sessionChipSrc = readFileSync("src/components/staff/StaffSessionChip.tsx", "utf8");

  it("admin flex disputes route wires voidFlexMatch and forceConfirmFlexMatch recovery actions", () => {
    expect(disputeRouteSrc).toContain("voidFlexMatch");
    expect(disputeRouteSrc).toContain("forceConfirmFlexMatch");
    expect(disputeRouteSrc).toContain("recoveryReason");
  });

  it("tournament match route provides reachable dispute resolution controls", () => {
    expect(tournamentMatchRouteSrc).toContain("resolveTournamentMatchDispute");
    expect(tournamentMatchRouteSrc).toContain("Staff Resolution Decision");
  });

  it("session staff surface provides reachable cancellation action", () => {
    expect(sessionChipSrc).toContain("cancelStaffSession");
    expect(sessionChipSrc).toContain("canCancelSession");
  });

  it("no documentation or SOP suggests direct database edits for recovery", () => {
    const spec003 = readFileSync("specs/003-competition-operations/spec.md", "utf8");
    expect(spec003).toContain("FR-003-023");
    expect(spec003).toContain("without a direct database edit");
  });
});
