import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/**
 * Source invariants for three fixes that are only reachable through
 * service-role code paths, where the database triggers that normally enforce
 * them are deliberately bypassed. A behavioural test would need a live
 * privileged DB session, so we pin the guards at the source level instead.
 */
describe("moderation + refund invariants", () => {
  it("leaveSession refuses to clear a kicked status", () => {
    const src = read("src/lib/sessions.functions.ts");
    const fn = src.slice(src.indexOf("export const leaveSession"));
    const body = fn.slice(0, fn.indexOf("export const checkInWithQr"));
    expect(body).toMatch(/=== "kicked"/);
    // The kicked check must come before the atomic leave transition.
    expect(body.indexOf('=== "kicked"')).toBeLessThan(
      body.indexOf('"release_session_participant_and_promote_waitlist"'),
    );
  });

  // The payment CAS, lost-race refusal and actor audit are exercised against
  // the real core in admin-payment-server-boundary.test.ts.

  it("host removal promotes the waitlist through the atomic RPC", () => {
    const src = read("src/lib/host-ops.functions.ts");
    const start = src.indexOf("export const removeParticipant");
    const end = src.indexOf("export const markParticipantAttended", start);
    const body = src.slice(start, end);
    expect(body).toContain('"release_session_participant_and_promote_waitlist"');
    expect(body).toContain('p_action: "host_kick"');
    expect(body).toContain("transition.promoted_user_id");
    expect(body).not.toContain('"promote_next_waitlist_player"');
    // The old non-atomic select-then-update promotion must not come back.
    expect(src).not.toMatch(/\.eq\("status", "waitlist"\)[\s\S]{0,120}\.order\("joined_at"/);
  });
});
