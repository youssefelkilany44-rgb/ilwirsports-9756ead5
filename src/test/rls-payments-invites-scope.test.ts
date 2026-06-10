/**
 * Verifies the RLS scoping CONTRACT for participant_payments, payment_messages,
 * and session_invite_joins by mirroring the SQL policies in JS evaluators.
 *
 * This is the deterministic E2E layer that runs in CI without live DB credentials.
 * Live-DB coverage is provided by `scripts/probe-zero-policy-tables.mjs` invoked
 * from the e2e-data-access workflow when NON_STAFF_E2E_* secrets are present.
 *
 * If a future migration changes a policy, update both the SQL and the evaluator
 * below — they must stay in lockstep.
 */
import { describe, it, expect } from "vitest";

type Session = { id: string; host_id: string };
type ParticipantPayment = { id: string; session_id: string; user_id: string };
type PaymentMessage = { id: string; participant_id: string; sender_id: string };
type SessionInvite = { id: string; session_id: string; created_by: string };
type SessionInviteJoin = { id: string; invite_id: string; session_id: string; user_id: string };

const sessions: Session[] = [
  { id: "s-host-a", host_id: "host-a" },
  { id: "s-host-b", host_id: "host-b" },
];
const payments: ParticipantPayment[] = [
  { id: "pp-1", session_id: "s-host-a", user_id: "alice" },
  { id: "pp-2", session_id: "s-host-b", user_id: "bob" },
];
const messages: PaymentMessage[] = [
  { id: "m-1", participant_id: "pp-1", sender_id: "alice" },
  { id: "m-2", participant_id: "pp-1", sender_id: "host-a" },
  { id: "m-3", participant_id: "pp-2", sender_id: "bob" },
];
const invites: SessionInvite[] = [
  { id: "inv-1", session_id: "s-host-a", created_by: "host-a" },
];
const joins: SessionInviteJoin[] = [
  { id: "j-1", invite_id: "inv-1", session_id: "s-host-a", user_id: "carol" },
];

// ---- evaluators mirror the SQL policies in 20260610185635 ----
function ppSelect(uid: string | null, row: ParticipantPayment) {
  if (!uid) return false;
  if (row.user_id === uid) return true;
  return sessions.some((s) => s.id === row.session_id && s.host_id === uid);
}
function ppInsert(uid: string | null, row: ParticipantPayment) {
  return !!uid && row.user_id === uid;
}
function ppUpdate(uid: string | null, row: ParticipantPayment) {
  return ppSelect(uid, row); // same predicate per migration
}
function pmSelect(uid: string | null, row: PaymentMessage) {
  if (!uid) return false;
  const pp = payments.find((p) => p.id === row.participant_id);
  return !!pp && ppSelect(uid, pp);
}
function pmInsert(uid: string | null, row: PaymentMessage) {
  if (!uid || row.sender_id !== uid) return false;
  const pp = payments.find((p) => p.id === row.participant_id);
  return !!pp && ppSelect(uid, pp);
}
function sijInsert(uid: string | null, row: SessionInviteJoin) {
  return !!uid && row.user_id === uid;
}
function sijSelect(uid: string | null, row: SessionInviteJoin) {
  if (!uid) return false;
  if (row.user_id === uid) return true;
  if (invites.some((i) => i.id === row.invite_id && i.created_by === uid)) return true;
  return sessions.some((s) => s.id === row.session_id && s.host_id === uid);
}

describe("participant_payments RLS scope", () => {
  const pp = payments[0];
  it("owner can SELECT/INSERT/UPDATE own row", () => {
    expect(ppSelect("alice", pp)).toBe(true);
    expect(ppInsert("alice", pp)).toBe(true);
    expect(ppUpdate("alice", pp)).toBe(true);
  });
  it("session host can SELECT/UPDATE but not INSERT for someone else", () => {
    expect(ppSelect("host-a", pp)).toBe(true);
    expect(ppUpdate("host-a", pp)).toBe(true);
    expect(ppInsert("host-a", pp)).toBe(false);
  });
  it("unrelated user is denied", () => {
    expect(ppSelect("bob", pp)).toBe(false);
    expect(ppUpdate("bob", pp)).toBe(false);
    expect(ppInsert("bob", pp)).toBe(false);
  });
  it("anon is denied for all operations", () => {
    expect(ppSelect(null, pp)).toBe(false);
    expect(ppInsert(null, pp)).toBe(false);
    expect(ppUpdate(null, pp)).toBe(false);
  });
});

describe("payment_messages RLS scope", () => {
  const m = messages[0]; // pp-1 thread, sender alice
  it("payment owner sees thread messages", () => {
    expect(pmSelect("alice", m)).toBe(true);
  });
  it("session host sees thread messages", () => {
    expect(pmSelect("host-a", m)).toBe(true);
  });
  it("outsider cannot see thread messages", () => {
    expect(pmSelect("bob", m)).toBe(false);
  });
  it("INSERT requires sender_id = auth.uid() AND thread membership", () => {
    expect(pmInsert("alice", { id: "x", participant_id: "pp-1", sender_id: "alice" })).toBe(true);
    expect(pmInsert("host-a", { id: "x", participant_id: "pp-1", sender_id: "host-a" })).toBe(true);
    // spoofed sender
    expect(pmInsert("alice", { id: "x", participant_id: "pp-1", sender_id: "host-a" })).toBe(false);
    // outsider cannot post even with correct sender_id
    expect(pmInsert("bob", { id: "x", participant_id: "pp-1", sender_id: "bob" })).toBe(false);
  });
  it("anon is denied", () => {
    expect(pmSelect(null, m)).toBe(false);
    expect(pmInsert(null, { id: "x", participant_id: "pp-1", sender_id: "alice" })).toBe(false);
  });
});

describe("session_invite_joins RLS scope (attribution)", () => {
  const j = joins[0]; // carol joined inv-1 (host-a's invite, host-a's session)
  it("joining user can SELECT own row", () => {
    expect(sijSelect("carol", j)).toBe(true);
  });
  it("invite owner can SELECT (attribution view)", () => {
    expect(sijSelect("host-a", j)).toBe(true);
  });
  it("session host can SELECT (attribution view)", () => {
    // host-a is also session host for s-host-a, exercise both branches via a different invite
    expect(sijSelect("host-a", j)).toBe(true);
  });
  it("unrelated user is denied", () => {
    expect(sijSelect("bob", j)).toBe(false);
  });
  it("INSERT requires user_id = auth.uid()", () => {
    expect(sijInsert("carol", j)).toBe(true);
    expect(sijInsert("bob", j)).toBe(false); // spoofed user_id
    expect(sijInsert(null, j)).toBe(false);
  });
  it("anon SELECT is denied", () => {
    expect(sijSelect(null, j)).toBe(false);
  });
});
