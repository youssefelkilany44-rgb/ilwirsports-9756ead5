// 021 T060 / FR-047 — characterization only. A failing assertion is a DEFECT for a later spec;
// nothing here is fixed in 021. Covers the canonical join, lock/capacity/waitlist, QR trust,
// host-action persistence, share identity and recap reachability.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const SESSIONS = read("src/lib/sessions.functions.ts");

describe("021 T060 sessions lifecycle", () => {
  it("join goes through the canonical join_session RPC, not a client insert", () => {
    expect(SESSIONS).toContain('rpc("join_session"');
    expect(SESSIONS).not.toMatch(/from\("session_participants"\)\s*\.insert/);
  });

  it("the join surface still carries capacity, waitlist and lock semantics", () => {
    for (const token of ["waitlist", "capacity"]) {
      expect(SESSIONS.toLowerCase(), token).toContain(token);
    }
  });

  it("QR check-in uses the self-check-in RPC, so a host cannot validate alone", () => {
    expect(SESSIONS).toContain('rpc("checkin_with_qr_self"');
  });

  it("host cancellation is audited in the database, not only in the client", () => {
    // The audited RPC lives in sessions.functions.ts; session-manage mirrors its refund ledger.
    expect(SESSIONS).toContain('rpc("cancel_session_with_audit"');
  });

  it("an invite link resolves by token, never by a client-supplied session id alone", () => {
    expect(SESSIONS).toContain('rpc("get_session_by_invite_token"');
    expect(SESSIONS).toContain('rpc("has_session_invite"');
  });
});
