import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Challenge-authority invariants (migration 20260918 + attendance.functions).
 *
 * A host who can see a roster can derive any participant UUID — so a bare
 * UUID must never create verified attendance, and no DB read may leak a
 * reusable credential. These tests parse source to lock the trust model:
 * if a future edit re-opens the bare-UUID mutation path, stores a raw
 * nonce, or grants clients a read policy on the challenge table, this
 * suite fails before the weakness can ship.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const APP = "src/lib/attendance.functions.ts";
const MIG =
  "supabase/migrations/20260918090000_attendance_qr_challenge_authority.sql";

describe("QR challenge authority — app code", () => {
  it("runScan never calls the token-only stamp RPC", () => {
    const src = read(APP);
    expect(src).not.toContain("stamp_verified_attendance_by_host");
  });

  it("runScan consumes a one-time challenge for every mutation", () => {
    const src = read(APP);
    expect(src).toContain("consume_attendance_challenge");
  });

  it("bare participant UUIDs are refused for mutation, not stamped", () => {
    const src = read(APP);
    expect(src).toMatch(/needs_qr/);
    // The refusal must name the honest alternative (host-attested path),
    // never suggest retrying the UUID.
    expect(src).toMatch(/alone cannot verify|no live verification credential/);
  });

  it("the session qr_token is never selected into the scan path", () => {
    const src = read(APP);
    // runScan's session read must not include qr_token (it is no longer the
    // possession proof, and selecting it widens exposure).
    const runScan = src.slice(src.indexOf("async function runScan"));
    const lookupAt = runScan.indexOf("lookupParticipantForScan");
    const body = lookupAt > 0 ? runScan.slice(0, lookupAt) : runScan;
    expect(body).not.toMatch(/qr_token/);
  });

  it("mint responses carry challenge credentials, never Math.random", () => {
    const src = read(APP);
    expect(src).toContain("mint_attendance_challenge");
    expect(src).not.toMatch(/Math\.random\(\)\.toString\(36\)/);
  });
});

describe("QR challenge authority — migration SQL", () => {
  it("stores only hashes, never raw nonces", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/nonce_hash\s+text NOT NULL/);
    expect(sql).not.toMatch(/nonce\s+text NOT NULL/);
    expect(sql).toMatch(/digest\(.*sha256/);
  });

  it("grants clients no read path on the challenge table", () => {
    const sql = read(MIG);
    // RLS enabled, and no policy grants SELECT to authenticated/anon.
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    const policies = sql.match(/CREATE POLICY[^;]+;/g) ?? [];
    expect(policies).toEqual([]);
  });

  it("consume marks the credential spent before stamping (replay-safe)", () => {
    const sql = read(MIG);
    const fn = sql.slice(sql.indexOf("consume_attendance_challenge"));
    const markAt = fn.indexOf("SET consumed_at");
    const stampAt = fn.indexOf("SET status = 'attended'");
    expect(markAt).toBeGreaterThan(-1);
    expect(stampAt).toBeGreaterThan(-1);
    expect(markAt).toBeLessThan(stampAt);
  });

  it("consume rejects expired, replayed, mismatched, and unbound credentials", () => {
    const sql = read(MIG);
    for (const code of [
      "challenge_replayed",
      "challenge_expired",
      "invalid_credential",
      "binding_mismatch",
      "not_unlocked",
      "invalid_status_transition",
      "session_cancelled",
      "session_ended",
      "not_host",
      "not_owner",
    ]) {
      expect(sql).toContain(code);
    }
  });

  it("attended_at writes are gated behind the stamper flag", () => {
    const sql = read(MIG);
    expect(sql).toContain("guard_session_participant_attended_at");
    expect(sql).toContain("ilwir.attendance_stamp_authorized");
    expect(sql).toContain("participant_protected_fields");
  });

  it("mint is joined-only, rate-limited, and crypto-random", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/gen_random_bytes\(32\)/);
    expect(sql).toMatch(/challenge_rate_limited/);
    expect(sql).toMatch(/invalid_status_transition/);
  });

  it("mint, consume, and self check-in are executable by authenticated users only", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.mint_attendance_challenge\(uuid\) TO authenticated/);
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.consume_attendance_challenge\(uuid, text, text\)/,
    );
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.consume_attendance_challenge/);
  });
});
