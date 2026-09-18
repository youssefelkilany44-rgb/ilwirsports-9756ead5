import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Session-chat RLS narrowing invariants (migration 20260918110000).
 *
 * Postgres permissive policies OR together, so a broad policy anywhere ORs
 * around every narrow one. The fix narrows inside the shared predicate
 * (can_chat_in_session → is_session_unlocked) instead of dropping policies,
 * so no legitimate path is orphaned — and these tests fail if a future
 * migration re-broadens the predicate, re-adds a participant-wide policy,
 * or drops the send-side chat-open gate.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MIG = "supabase/migrations/20260918110000_session_chat_rls_narrow.sql";

describe("session chat RLS narrowing", () => {
  it("can_chat_in_session delegates to the unlock authority, not raw participation", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/can_chat_in_session[\s\S]{0,400}is_session_unlocked/);
    // Strip comments: the header documents the old predicate by name.
    const body = sql.replace(/--[^\n]*/g, "");
    expect(body).not.toMatch(/is_session_participant/);
  });

  it("sending requires the chat to be open, not merely unlocked", () => {
    const sql = read(MIG);
    const send = sql.slice(sql.indexOf("session_chat send participants"));
    expect(send).toMatch(/is_session_chat_open/);
  });

  it("reactions follow read/send access instead of raw participation", () => {
    const sql = read(MIG);
    expect(sql).not.toMatch(/is_session_participant\(m\.session_id/);
    expect(sql).toMatch(/is_session_unlocked\(m\.session_id/);
    expect(sql).toMatch(/is_session_chat_open\(m\.session_id/);
  });

  it("host and admin bypasses are preserved", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/is_session_host\(session_id, auth\.uid\(\)\)/);
    expect(sql).toMatch(/has_role\(auth\.uid\(\), 'admin'/);
  });

  it("no policy is dropped without a replacement in the same migration", () => {
    const sql = read(MIG);
    const drops = sql.match(/DROP POLICY IF EXISTS "[^"]+" ON public\.session_chat_messages/g) ?? [];
    const creates = sql.match(/CREATE POLICY "[^"]+"\s+ON public\.session_chat_messages/g) ?? [];
    // Exactly the send policy is replaced; read/delete/moderation untouched.
    expect(drops.length).toBe(1);
    expect(creates.length).toBe(1);
  });
});
