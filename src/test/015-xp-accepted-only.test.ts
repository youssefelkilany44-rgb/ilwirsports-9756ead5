/**
 * 015 T054 [FR-G03] — XP/attendance credit is earned ONLY from accepted proofs.
 *
 * A proof's `decision` is the single reward-bearing truth:
 *   accept  → credit (XP awarded once, idempotent)
 *   review  → none
 *   reject  → none
 *   accept downgraded to review by the anomaly sweep (T053) → none
 *
 * Pins both the pure helpers and the session-wrapup consumers (which must never
 * fall back to the legacy `session_participants.status` flag).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  acceptedAttendanceUserIds,
  earnsAttendanceCredit,
  effectiveAttendanceDecision,
  isAcceptedProof,
} from "@/lib/sessions/attendance-verification";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const U = "user-1";

describe("T054 · proof decision is the reward gate", () => {
  it("accept → credit (awarded once per user)", () => {
    expect(isAcceptedProof({ decision: "accept" })).toBe(true);
    expect(earnsAttendanceCredit([{ user_id: U, decision: "accept" }], U)).toBe(true);
    // Multiple accepts for the same user still yield ONE credit entry.
    const roll = acceptedAttendanceUserIds([
      { user_id: U, decision: "accept", created_at: "2026-10-01T10:00:00Z" },
      { user_id: U, decision: "accept", created_at: "2026-10-01T10:01:00Z" },
    ]);
    expect(roll.size).toBe(1);
    expect(roll.has(U)).toBe(true);
  });

  it("review → no credit", () => {
    expect(isAcceptedProof({ decision: "review" })).toBe(false);
    expect(earnsAttendanceCredit([{ user_id: U, decision: "review" }], U)).toBe(false);
    expect(acceptedAttendanceUserIds([{ user_id: U, decision: "review" }]).size).toBe(0);
  });

  it("reject → no credit", () => {
    expect(isAcceptedProof({ decision: "reject" })).toBe(false);
    expect(earnsAttendanceCredit([{ user_id: U, decision: "reject" }], U)).toBe(false);
    expect(acceptedAttendanceUserIds([{ user_id: U, decision: "reject" }]).size).toBe(0);
  });

  it("a downgraded proof (accept → review) awards nothing", () => {
    // In-place downgrade: the row now reads review.
    expect(earnsAttendanceCredit([{ user_id: U, decision: "review" }], U)).toBe(false);
    // Historical accept + later downgrade: the latest decision wins.
    expect(
      effectiveAttendanceDecision(
        [
          { user_id: U, decision: "accept", created_at: "2026-10-01T10:00:00Z" },
          { user_id: U, decision: "review", created_at: "2026-10-01T10:05:00Z" },
        ],
        U,
      ),
    ).toBe("review");
    expect(
      earnsAttendanceCredit(
        [
          { user_id: U, decision: "accept", created_at: "2026-10-01T10:00:00Z" },
          { user_id: U, decision: "review", created_at: "2026-10-01T10:05:00Z" },
        ],
        U,
      ),
    ).toBe(false);
  });

  it("no proof at all → no credit", () => {
    expect(effectiveAttendanceDecision([], U)).toBe(null);
    expect(earnsAttendanceCredit([], U)).toBe(false);
  });
});

describe("T054 · session-wrapup consumes accepted proofs only", () => {
  const src = read("src/lib/session-wrapup.functions.ts");

  it("derives attendance from attendance_proofs (accepted roll)", () => {
    expect(src).toContain('from("attendance_proofs")');
    expect(src).toContain("acceptedAttendanceUserIds");
    expect(src).toContain("loadAcceptedAttendance");
  });

  it("never credits from the legacy participant status flag", () => {
    expect(src).not.toContain('status === "attended"');
    expect(src).not.toContain("status === 'attended'");
  });

  it("gates the MVP XP award on an accepted proof and keeps it idempotent", () => {
    expect(src).toContain("if (accepted.has(winner))");
    // award_xp is idempotent via (ref_type, ref_id) → xp_events.
    expect(src).toContain('_ref_type: "session"');
    expect(src).toContain("_ref_id: args.session_id");
  });
});

describe("T054 · isAcceptedProof is a strict single-decision check", () => {
  it("only the literal 'accept' is truthy", () => {
    const helper = read("src/lib/sessions/attendance-verification.ts");
    expect(helper).toContain('row?.decision === "accept"');
  });
});
