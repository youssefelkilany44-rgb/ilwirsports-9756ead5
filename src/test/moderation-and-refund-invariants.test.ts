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

  it("admin payment status update is a compare-and-set with an audit trail", () => {
    const src = read("src/lib/admin.functions.ts");
    const start = src.indexOf("export async function updatePaymentStatusCore(");
    expect(start).toBeGreaterThanOrEqual(0);
    const nextExport = src.indexOf("\nexport ", start + 1);
    const body = src.slice(start, nextExport === -1 ? undefined : nextExport);
    // Compare-and-set: the update is scoped to the previously-read status.
    expect(body).toMatch(/\.eq\("status", previousStatus\)/);
    // A lost race must fail loudly rather than silently re-running refunds.
    expect(body).toMatch(/changed by someone else/i);
    // Every staff-driven money transition is recorded with an actor.
    expect(body).toMatch(/logPaymentAudit/);
    expect(body).toMatch(/actor_id: userId/);
  });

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
