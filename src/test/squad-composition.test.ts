import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  formatSquadCounts,
  sportUsesPositions,
  summariseSquad,
} from "@/lib/squad-composition";

/**
 * Squad shape for pickup football/futsal. The verdict exists to catch the one
 * failure every pickup game hits — ten forwards and nobody in goal — so that
 * case is named explicitly rather than lumped into "unbalanced".
 */

describe("sportUsesPositions", () => {
  it("is on for the pitch sports and off for everything else", () => {
    expect(sportUsesPositions("football")).toBe(true);
    expect(sportUsesPositions("Futsal")).toBe(true);
    expect(sportUsesPositions(" soccer ")).toBe(true);
    expect(sportUsesPositions("tennis")).toBe(false);
    expect(sportUsesPositions(null)).toBe(false);
  });
});

describe("summariseSquad", () => {
  it("counts only real positions and ignores junk", () => {
    const s = summariseSquad(["GK", "DEF", "DEF", "MID", "striker", null, "MID"]);
    expect(s.counts).toEqual({ GK: 1, DEF: 2, MID: 2, FWD: 0 });
    // "striker" and null are not positions — they must not inflate the total.
    expect(s.total).toBe(5);
  });

  it("says nothing meaningful about an empty or tiny pool", () => {
    expect(summariseSquad([]).verdict).toBe("empty");
    expect(summariseSquad(["FWD", "FWD"]).verdict).toBe("thin");
  });

  it("flags a keeper-less squad ahead of any other complaint", () => {
    // Five forwards and no keeper: BOTH stacked and keeperless — the keeper
    // is the blocking problem, so that is what the player is told.
    const s = summariseSquad(["FWD", "FWD", "FWD", "FWD", "FWD"]);
    expect(s.verdict).toBe("no_keeper");
    expect(s.label).toMatch(/keeper/i);
  });

  it("flags the line that dominates the outfield", () => {
    const s = summariseSquad(["GK", "FWD", "FWD", "FWD", "MID"]);
    expect(s.verdict).toBe("stacked");
    expect(s.stackedLine).toBe("FWD");
    expect(s.label).toBe("Heavy on FWD");
  });

  it("calls a real match balanced", () => {
    const s = summariseSquad([
      "GK", "GK",
      "DEF", "DEF", "DEF", "DEF",
      "MID", "MID", "MID", "MID", "MID", "MID",
      "FWD", "FWD", "FWD", "FWD",
    ]);
    expect(s.verdict).toBe("balanced");
    expect(s.label).toBe("Balanced");
    expect(formatSquadCounts(s.counts)).toBe("2 GK · 4 DEF · 6 MID · 4 FWD");
  });

  it("does not call an exact half-share stacked (threshold is strictly greater)", () => {
    // 3 of 6 outfield = 50% exactly — a 3-3 split is a shape, not a problem.
    const s = summariseSquad(["GK", "MID", "MID", "MID", "DEF", "DEF", "FWD"]);
    expect(s.verdict).toBe("balanced");
  });
});

describe("formatSquadCounts", () => {
  it("omits lines nobody has taken", () => {
    expect(formatSquadCounts({ GK: 1, DEF: 0, MID: 2, FWD: 0 })).toBe("1 GK · 2 MID");
  });
  it("is empty when the squad is", () => {
    expect(formatSquadCounts({ GK: 0, DEF: 0, MID: 0, FWD: 0 })).toBe("");
  });
});

describe("position data contract survives the 030 YOUR POSITION panel removal", () => {
  const route = readFileSync(
    join(process.cwd(), "src/routes/sessions.$sessionId.tsx"),
    "utf8",
  );
  const server = readFileSync(join(process.cwd(), "src/lib/sessions.functions.ts"), "utf8");
  const picker = readFileSync(
    join(process.cwd(), "src/components/sessions/PositionPicker.tsx"),
    "utf8",
  );

  it("the detail page no longer mounts the panel, but still owns the position write path", () => {
    // 030: the owner removed the "YOUR POSITION" panel from session detail.
    // The server contract, optimistic update and rollback must survive for the
    // lineup flow, and the settings page keeps its own separate picker.
    expect(route).not.toContain("<PositionPicker");
    expect(route).not.toContain("sportUsesPositions(s.sports?.name ?? null)");
    expect(route).toContain("async function savePosition(");
    expect(route).toContain("setPosition({ data: { sessionId, position: pos } })");
  });

  it("persists the pick through setMySessionPosition", () => {
    expect(route).toContain("setMySessionPosition");
    expect(server).toContain("export const setMySessionPosition");
  });

  it("PROJECTS position — an under-projected select would count every squad as empty", () => {
    expect(server).toContain('rsvp_at, position"');
  });

  it("optimistically updates the SAME query key the page reads", () => {
    // A mismatched key is a silent no-op: the tap appears to do nothing.
    expect(route).toContain('const key = ["session", sessionId]');
    expect(route).toContain('queryKey: ["session", sessionId]');
  });

  it("rolls back and tells the player when the write fails", () => {
    expect(route).toContain("qc.setQueryData(key, prev)");
    expect(route).toContain("Couldn't save your position");
  });

  it("counts only ACTIVE seats in the squad pill, not the waitlist", () => {
    expect(route).toContain('p.status === "joined" || p.status === "attended"');
  });

  it("renders the pill in the documented shape", () => {
    expect(picker).toContain("`Squad: ${formatSquadCounts(summary.counts)} (${summary.label})`");
  });
});
