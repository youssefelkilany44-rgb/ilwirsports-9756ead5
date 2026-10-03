/**
 * Two players scanning at the same moment must still register attendance.
 *
 * scanFlexMatchQR used to read the match row, write its own scanned_at, and
 * then decide whether BOTH sides had scanned using the row it had read BEFORE
 * the write. Both players are standing at the same court scanning within
 * seconds of each other, so the two calls overlap constantly: each loaded the
 * row before the other's UPDATE committed, each saw the opponent's column as
 * null, and each computed bothScanned = false. The match never reached
 * "attended".
 *
 * Worse, the timestamp columns were directly writable by any participant, so
 * the ceremony could be bypassed without ever presenting the token.
 *
 * The fix moves verification AND the write into the record_flex_scan RPC
 * (SECURITY DEFINER, migration 20260925120000): token-checked, side-resolved
 * (partners included), decided-from-the-written-row, and serialised on the
 * row lock. Direct client UPDATE of the scan columns is revoked. These tests
 * pin the property at the source; the concurrency proof lives in
 * flex-write-authority-postgres.test.ts on a real engine.
 *
 * Spec 015 T070 retires the static token for a 6-char rotating code
 * (migration 20261003105000): code-checked (HMAC, 15 s steps, t/t-1),
 * single-consume per (match, step, side), SQL-owned rate limit. The pins
 * below track the v2 ceremony; the race-freedom properties are unchanged.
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

describe("scanFlexMatchQR verifies and writes through the record_flex_scan RPC", () => {
  it("calls the RPC with match id and presented code, never a direct UPDATE", () => {
    expect(scanFn).toMatch(/\.rpc\("record_flex_scan"/);
    expect(scanFn).toMatch(/_match_id: data\.match_id/);
    expect(scanFn).toMatch(/_code: data\.code/);
    expect(scanFn).toMatch(/_geo:/);
    expect(scanFn).not.toMatch(/\.update\(patch\)/);
  });

  it("maps RPC rejections to the documented ceremony error codes", () => {
    expect(scanFn).toMatch(
      /match_not_found\|match_not_ready\|not_participant\|issuer_cannot_self_scan\|flex_scan_rate_limited/,
    );
    expect(scanFn).toMatch(/invalid_code\|flex_scan_already_consumed/);
  });

  it("derives attendance from the RPC-decided outcome", () => {
    expect(scanFn).toMatch(/const bothScanned = !!s\.both_scanned/);
    expect(scanFn).toMatch(/if \(s\.already_scanned\)/);
  });

  it("still writes the scanner's own attendance row idempotently", () => {
    expect(scanFn).toMatch(/from\("flex_match_attendance"\)\s*\.upsert/);
    expect(scanFn).toMatch(/onConflict: "match_id,user_id"/);
    expect(scanFn).toMatch(/ignoreDuplicates: true/);
  });
});

describe("the guards that made the race unrecoverable stay in place", () => {
  it("still short-circuits a repeat scan by the same player", () => {
    expect(scanFn).toMatch(/already_scanned/);
  });

  it("still refuses a non-participant, a bad code and a consumed code", () => {
    expect(scanFn).toMatch(/not_participant/);
    expect(scanFn).toMatch(/invalid_code/);
    expect(scanFn).toMatch(/flex_scan_already_consumed/);
  });

  it("still rate-limits repeated invalid codes — in SQL, not in the app", () => {
    expect(scanFn).toMatch(/flex_scan_rate_limited/);
    // The v1 app-level window (audit-threshold + retry_after_seconds) is
    // retired: flex_scan_attempts is written and enforced inside the RPC, and
    // a RAISE there would roll the attempt row back (see migration header).
    expect(scanFn).not.toMatch(/RL_THRESHOLD/);
    expect(scanFn).not.toMatch(/retry_after_seconds/);
  });

  it("still audits every outcome, and never lets an audit failure break the scan", () => {
    expect(scanFn).toMatch(/flex_match_scan_audit/);
    expect(scanFn).toMatch(/audit failure must never break the flow/);
  });
});
