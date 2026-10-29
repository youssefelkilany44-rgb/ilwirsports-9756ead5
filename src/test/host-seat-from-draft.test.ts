/**
 * Host seating: the wizard's picker and the submit path must resolve the same
 * seat, and a sport without a team sheet must resolve to nothing (never a
 * phantom slot).
 */
import { describe, it, expect } from "vitest";
import {
  DEFAULT_TEAMS_LINEUP,
  hostSeatFromDraft,
} from "@/components/lineup/TeamsLineupStep";

describe("hostSeatFromDraft", () => {
  it("defaults to team 0 and the goalkeeper slot", () => {
    const seat = hostSeatFromDraft("Football", "11v11", DEFAULT_TEAMS_LINEUP, 0, null);
    expect(seat).toEqual({ teamIndex: 0, slot: "GK" });
  });

  it("keeps a chosen team and slot", () => {
    const seat = hostSeatFromDraft("Football", "11v11", DEFAULT_TEAMS_LINEUP, 1, "CB2");
    expect(seat).toEqual({ teamIndex: 1, slot: "CB2" });
  });

  it("accepts SUB", () => {
    const seat = hostSeatFromDraft("Football", "11v11", DEFAULT_TEAMS_LINEUP, 0, "SUB");
    expect(seat?.slot).toBe("SUB");
  });

  it("falls back to the first slot for an unknown slot key", () => {
    const seat = hostSeatFromDraft("Football", "11v11", DEFAULT_TEAMS_LINEUP, 0, "NOPE");
    expect(seat?.slot).toBe("GK");
  });

  it("clamps a team index outside the team count", () => {
    const draft = { ...DEFAULT_TEAMS_LINEUP, teamCount: 2 as const };
    expect(hostSeatFromDraft("Football", "11v11", draft, 9, "GK")?.teamIndex).toBe(1);
    expect(hostSeatFromDraft("Football", "11v11", draft, -3, "GK")?.teamIndex).toBe(0);
    expect(hostSeatFromDraft("Football", "11v11", draft, "x", "GK")?.teamIndex).toBe(0);
  });

  it("returns null when the lineup is off", () => {
    const draft = { ...DEFAULT_TEAMS_LINEUP, enabled: false };
    expect(hostSeatFromDraft("Football", "11v11", draft, 0, "GK")).toBeNull();
  });

  it("returns null for a sport without a team sheet", () => {
    expect(hostSeatFromDraft("Badminton", "doubles", DEFAULT_TEAMS_LINEUP, 0, "GK")).toBeNull();
    expect(hostSeatFromDraft(null, null, DEFAULT_TEAMS_LINEUP, 0, "GK")).toBeNull();
  });

  it("returns null when the format has no formation", () => {
    expect(hostSeatFromDraft("Football", null, DEFAULT_TEAMS_LINEUP, 0, "GK")).toBeNull();
  });
});
