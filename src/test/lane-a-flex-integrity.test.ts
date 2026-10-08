/**
 * Lane A — Flex League integrity fixes.
 *
 * Two gaps were traced end-to-end and closed here:
 *
 * 1. The reported WINNER was taken from the request body. `flex_match_results`
 *    keeps `sets` and `winner_side` as independent columns, and the standings
 *    trigger tallies sets from one while awarding the win from the other, so a
 *    hand-rolled report could hand the win to the side that lost the sets.
 *    `validateReportedWinner` is the server-side authority; the pure rules are
 *    tested directly and the three call sites are pinned at the source.
 *
 * 2. scanFlexMatchQR upserted attendance rows for BOTH sides under the
 *    scanner's own JWT. RLS on flex_match_attendance admits only
 *    `user_id = auth.uid()` (or the season organizer), so the statement failed
 *    its WITH CHECK on the opponent's row and Postgres rolled the whole upsert
 *    back — a QR-verified match ended up with no attendance rows at all, and
 *    the first scanner's row was never written because the write sat inside the
 *    `bothScanned` branch.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateReportedWinner } from "@/lib/flex-set-score";

const src = readFileSync(resolve(process.cwd(), "src/lib/flex-leagues.functions.ts"), "utf8");

const bodyOf = (startMarker: string, endMarker: string) => {
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
};

describe("validateReportedWinner — the winner must be the winner the sets produce", () => {
  it("accepts a report whose declared winner matches the sets", () => {
    expect(validateReportedWinner([{ a: 6, b: 4 }, { a: 6, b: 3 }], "a")).toBeNull();
    expect(validateReportedWinner([{ a: 4, b: 6 }, { a: 3, b: 6 }], "b")).toBeNull();
  });

  it("rejects a report that hands the win to the side that lost the sets", () => {
    // The exploit: 6-0 6-0 against you, reported as a win for your side.
    const problem = validateReportedWinner([{ a: 0, b: 6 }, { a: 0, b: 6 }], "a");
    expect(problem).toBeTruthy();
    expect(problem).toMatch(/does not match the sets/i);
    expect(problem).toContain("side A");
  });

  it("names the side the sets actually decided", () => {
    expect(validateReportedWinner([{ a: 3, b: 6 }, { a: 2, b: 6 }], "a")).toMatch(/side B/i);
  });

  it("still blocks an unusable score before it reaches the winner comparison", () => {
    expect(validateReportedWinner([], "a")).toMatch(/at least one set/i);
    expect(validateReportedWinner([{ a: 6, b: 4 }, { a: 3, b: 6 }], "a")).toMatch(/level/i);
    expect(validateReportedWinner([{ a: 7, b: 6 }], "a")).toMatch(/tiebreak points/i);
  });

  it("resolves a super tie-break before comparing the winner", () => {
    expect(
      validateReportedWinner([{ a: 7, b: 6, ta: 7, tb: 5 }, { a: 10, b: 8, superTb: true }], "a"),
    ).toBeNull();
    expect(
      validateReportedWinner([{ a: 7, b: 6, ta: 7, tb: 5 }, { a: 10, b: 8, superTb: true }], "b"),
    ).toMatch(/does not match the sets/i);
  });
});

describe("every path that can finalize a Flex result enforces it server-side", () => {
  it("reportFlexResult validates before the result row is written", () => {
    const body = bodyOf("export const reportFlexResult", "export const confirmFlexResult");
    expect(body).toContain("validateReportedWinner(data.sets, data.winner_side)");
    // ...and does so before the insert, not after.
    expect(body.indexOf("validateReportedWinner(data.sets, data.winner_side)")).toBeLessThan(
      body.indexOf('from("flex_match_results").insert'),
    );
  });

  it("organizerResolveDispute validates the final score through the shared authority", () => {
    const org = bodyOf("export const organizerResolveDispute", "export const autoConfirmStaleFlexResults");
    // D-236: the organizer delegates to the one shared finaliser.
    expect(org).toContain("finalizeFlexMatchResult(");
    const helper = bodyOf(
      "export async function finalizeFlexMatchResult",
      "export const acceptFlexMatch",
    );
    expect(helper).toContain("validateReportedWinner(sets, winnerSide)");
    // The last flex_match_results touch is the UPDATE that finalizes the score.
    expect(helper.indexOf("validateReportedWinner(sets, winnerSide)")).toBeLessThan(
      helper.lastIndexOf('.from("flex_match_results")'),
    );
  });

  it("the shared finaliser refuses a result the standings trigger already applied", () => {
    const helper = bodyOf(
      "export async function finalizeFlexMatchResult",
      "export const acceptFlexMatch",
    );
    // auto_confirmed -> confirmed re-fires the apply trigger (double tally +
    // double Glicko). Only an undecided result may be resolved; an already
    // final one is a no-op success.
    expect(helper).toContain("result_not_resolvable");
    expect(helper).toMatch(/result\.status !== "pending_confirm" && result\.status !== "disputed"/);
  });

  it("disputeFlexResult validates a counter-score and rejects a winner without sets", () => {
    const body = bodyOf("export const disputeFlexResult", "export const organizerResolveDispute");
    expect(body).toContain("validateReportedWinner(data.counter_sets, data.counter_winner_side)");
    expect(body).toContain("counter_winner_side_required");
    expect(body).toContain("counter_sets_required");
  });
});

describe("scanFlexMatchQR writes only the scanner's own attendance row", () => {
  const scanFn = bodyOf("export const scanFlexMatchQR", "export const listMyFlexMatchScanAudit");

  it("names the caller as the only user in the attendance upsert", () => {
    expect(scanFn).toMatch(
      /from\("flex_match_attendance"\)\s*\.upsert\(\s*\{\s*match_id: data\.match_id, user_id: userId \}/,
    );
    expect(scanFn).toMatch(/onConflict: "match_id,user_id"/);
  });

  it("never writes the opponent's row under the scanner's identity", () => {
    // The old shape built `rows` from aUser/bUser and failed RLS on the
    // opponent's row, rolling the whole statement back.
    expect(scanFn).not.toMatch(/user_id: aUser/);
    expect(scanFn).not.toMatch(/user_id: bUser/);
    expect(scanFn).not.toContain("const rows = [");
  });

  it("records the scanner even when they are the first of the two to scan", () => {
    const upsertAt = scanFn.indexOf('from("flex_match_attendance")');
    const bothScannedAt = scanFn.indexOf("if (bothScanned) {");
    expect(upsertAt).toBeGreaterThan(-1);
    expect(bothScannedAt).toBeGreaterThan(-1);
    // Outside the bothScanned branch: that branch only runs for the SECOND
    // scanner, so a first scanner's presence would otherwise never be stored.
    expect(upsertAt).toBeLessThan(bothScannedAt);
  });
});
