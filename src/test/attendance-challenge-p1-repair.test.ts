import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * P1-3 — the challenge-authority forgery paths are closed (code + migration
 * shape pins; runtime semantics are proven in
 * `attendance-challenge-p1-pglite.test.ts` on a real Postgres engine and in
 * `attendance-challenge-p1-postgres.test.ts` on disposable postgres:16).
 *
 * Defects closed by migration 20260923091000 (forward-only, no table/RLS/
 * grant changes):
 *   (a) attended rows could mint; consume's already-attended branch returned
 *       ok BEFORE the unlock gate (locked payer kept verified attendance).
 *   (b) mint had no time window (future/ended sessions minted live creds).
 *   (c) consume host_scan accepted host/admin only while the app contract
 *       (isAuthorizedScanner) allows active co-hosts — every co-host scan
 *       failed not_host. Repair admits active co-hosts in consume +
 *       get_session_qr_token and widens the scan page gate host->scanner.
 *   (d) NULL mode was refused only by three-valued accident; now explicit
 *       invalid_mode_null.
 */

const REPAIR = "supabase/migrations/20260923091000_attendance_challenge_p1_repair.sql";
const OLD = "supabase/migrations/20260918090000_attendance_qr_challenge_authority.sql";
const SCAN = "src/routes/sessions_.$sessionId.scan.tsx";
const ATT = "src/lib/attendance.functions.ts";

function sql(f: string): string {
  return readFileSync(join(process.cwd(), f), "utf8");
}

describe("P1-3 challenge repair — migration shape", () => {
  it("repair file exists and is forward-only (no destructive statements)", () => {
    const src = sql(REPAIR);
    expect(src).toContain("mint_attendance_challenge");
    expect(src).toContain("consume_attendance_challenge");
    expect(src).not.toMatch(/DROP TABLE|DELETE FROM public\.\w+;|TRUNCATE/i);
  });

  it("(a) mint refuses attended rows; unlock gate precedes the early return", () => {
    const src = sql(REPAIR);
    expect(src).toMatch(/IF v_part\.status <> 'joined' THEN/);
    expect(src).toContain("invalid_status_transition");
    const gate = src.indexOf("IF NOT (SELECT public.is_session_unlocked(v_ch.session_id, v_part.user_id)) THEN");
    const early = src.indexOf("already verified stays verified");
    expect(gate).toBeGreaterThan(-1);
    expect(early).toBeGreaterThan(gate);
  });

  it("(b) mint and consume enforce the check-in window", () => {
    const src = sql(REPAIR);
    expect(src.match(/checkin_window_closed/g)!.length).toBeGreaterThanOrEqual(2);
    expect(src).toContain("interval '30 minutes'");
    expect(src).toContain("interval '6 hours'");
  });

  it("(c) active co-hosts scan; revoked co-hosts do not", () => {
    const src = sql(REPAIR);
    expect(src).toContain("session_co_hosts");
    expect(src).toContain("revoked_at IS NULL");
    expect(src).toContain("get_session_qr_token");
    // The token accessor and consume share the co-host rule.
    const tokIdx = src.indexOf("CREATE OR REPLACE FUNCTION public.get_session_qr_token");
    const tokBody = src.slice(tokIdx, tokIdx + 2500);
    expect(tokBody).toContain("session_co_hosts");
  });

  it("(d) NULL mode is refused explicitly", () => {
    expect(sql(REPAIR)).toContain("invalid_mode_null");
  });

  it("(c) the scan page admits active co-hosts, not just the host", () => {
    const src = sql(SCAN);
    expect(src).toContain('.from("session_co_hosts")');
    expect(src).toContain('is("revoked_at", null)');
    // The RPC remains the trust anchor: the page comment says so.
    expect(src).toMatch(/RPC re-checks|RPC remains|trust/i);
  });

  it("the app scanner contract still requires a live challenge credential", () => {
    const src = sql(ATT);
    expect(src).toContain("consume_attendance_challenge");
    expect(src).toContain("needs_qr");
  });

  it("the production-applied old file is NOT edited; the repair carries the qualification", () => {
    // Forward-only discipline: the old body stays byte-identical to what
    // production applied (bare column names, including the ambiguous ones).
    // The repair file re-issues mint with table-qualified references.
    const old = sql(OLD);
    expect(old).not.toContain("attendance_qr_challenges.session_id");
    const repair = sql(REPAIR);
    expect(repair).toContain("attendance_qr_challenges.session_id");
    expect(repair).toContain("attendance_qr_challenges.expires_at");
  });
});
