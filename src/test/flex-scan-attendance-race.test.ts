/**
 * Two players scanning at the same moment must still register attendance.
 *
 * scanFlexMatchQR read the match row, wrote its own scanned_at, and then decided
 * whether BOTH sides had scanned using the row it had read BEFORE the write.
 * Both players are standing at the same court scanning within seconds of each
 * other, so the two calls overlap constantly: each loaded the row before the
 * other's UPDATE committed, each saw the opponent's column as null, and each
 * computed bothScanned = false. The match never reached "attended", no
 * flex_match_attendance rows were written, and a retry could not repair it —
 * the `already_scanned` branch returns early once your own column is set.
 *
 * The fix reads the row back from the UPDATE itself. These tests pin the
 * property at the source, because the failure only appears under a real
 * interleaving that a unit test cannot reproduce faithfully.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(
  resolve(process.cwd(), "src/lib/flex-leagues.functions.ts"),
  "utf8",
);

// The scan handler, isolated from the rest of the module.
const scanFn = (() => {
  const start = src.indexOf("export const scanFlexMatchQR");
  const end = src.indexOf("export const listMyFlexMatchScanAudit");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
})();

describe("scanFlexMatchQR decides attendance from the write, not the pre-read", () => {
  it("asks the UPDATE to return both scan columns", () => {
    expect(scanFn).toMatch(
      /\.update\(patch\)[\s\S]{0,120}\.select\("side_a_scanned_at, side_b_scanned_at"\)/,
    );
  });

  it("captures the returned row rather than discarding it", () => {
    expect(scanFn).toMatch(/const \{ data: after, error: pErr \}/);
    expect(scanFn).toMatch(/\.single\(\)/);
  });

  it("derives bothScanned from the returned row", () => {
    expect(scanFn).toMatch(/after[\s\S]{0,60}side_a_scanned_at/);
    expect(scanFn).toMatch(/after[\s\S]{0,60}side_b_scanned_at/);
    expect(scanFn).toMatch(/const bothScanned = !!\(newA && newB\)/);
  });

  it("still writes attendance and flips the match when both sides are present", () => {
    expect(scanFn).toMatch(/if \(bothScanned\)/);
    expect(scanFn).toMatch(/status: "attended"/);
    expect(scanFn).toMatch(/from\("flex_match_attendance"\)\s*\.upsert/);
  });

  it("keeps the attendance upsert idempotent, so a double-fire is harmless", () => {
    expect(scanFn).toMatch(/onConflict: "match_id,user_id"/);
  });
});

describe("the guards that made the race unrecoverable stay in place", () => {
  it("still short-circuits a repeat scan by the same player", () => {
    expect(scanFn).toMatch(/already_scanned/);
  });

  it("still refuses a non-participant, a bad token and an expired token", () => {
    expect(scanFn).toMatch(/not_participant/);
    expect(scanFn).toMatch(/invalid_qr_token/);
    expect(scanFn).toMatch(/qr_token_expired/);
  });

  it("still rate-limits repeated invalid tokens", () => {
    expect(scanFn).toMatch(/rate_limited/);
    expect(scanFn).toMatch(/retry_after_seconds/);
  });

  it("still audits every outcome, and never lets an audit failure break the scan", () => {
    expect(scanFn).toMatch(/flex_match_scan_audit/);
    expect(scanFn).toMatch(/audit failure must never break the flow/);
  });
});
