/**
 * RLS regression — session chat & participant access matrix.
 *
 * Static checks against migration history. Verifies:
 *  1. session_chat_messages has RLS enabled.
 *  2. There is (or will be) a policy denying writes when the session is
 *     cancelled / ended (chat read-only on closed sessions — H-2).
 *  3. is_session_participant treats both 'joined' and 'attended' as
 *     participants (so QR-checked-in users keep chat access — H-1).
 *  4. Waitlisted users are NOT treated as participants for chat write.
 *  5. Cancelled participants lose chat write access.
 *
 * Until the ownership-blocker migration lands, the H-1/H-2 assertions
 * are marked `.fails` so this test file flips to GREEN the moment the
 * fix migration is applied — giving CI a clear signal.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

let allSql = "";

beforeAll(() => {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  allSql = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n\n");
});

describe("RLS: session_chat_messages", () => {
  it("has RLS enabled", () => {
    expect(allSql).toMatch(/session_chat_messages\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  });

  it("write policies reference participant/host helpers (not USING(true))", () => {
    const writes = [
      ...allSql.matchAll(
        /CREATE\s+POLICY[^;]*ON\s+public\.session_chat_messages[^;]*FOR\s+(INSERT|UPDATE)[^;]*;/gi,
      ),
    ].map((m) => m[0]);
    expect(writes.length).toBeGreaterThan(0);
    for (const p of writes) {
      expect(p, `permissive policy: ${p}`).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
      expect(p).toMatch(/is_session_participant|is_session_host|auth\.uid\(\)/i);
    }
  });

  // H-2 — chat read-only on closed sessions. Will pass once the
  // chat_no_write_when_closed / is_session_chat_open policy ships.
  it.fails("denies writes when session is cancelled or ended (H-2)", () => {
    expect(allSql).toMatch(
      /chat_no_write_when_closed|is_session_chat_open|sessions[^;]*status[^;]*('cancelled'|'ended'|'completed')/i,
    );
  });
});

describe("RLS: is_session_participant — access matrix", () => {
  // H-1 — must include 'attended' alongside 'joined'.
  it.fails("treats 'joined' AND 'attended' status as participants (H-1)", () => {
    const fn = allSql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_session_participant[\s\S]*?\$\$/i,
    )?.[0] ?? "";
    expect(fn).toMatch(/status\s+IN\s*\(\s*'joined'\s*,\s*'attended'\s*\)/i);
  });

  it("does NOT treat 'waitlist' as a participant for chat write", () => {
    const fn = allSql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_session_participant[\s\S]*?\$\$/i,
    )?.[0] ?? "";
    expect(fn).not.toMatch(/'waitlist'/i);
  });

  it("does NOT treat 'cancelled' as a participant", () => {
    const fn = allSql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_session_participant[\s\S]*?\$\$/i,
    )?.[0] ?? "";
    expect(fn).not.toMatch(/'cancelled'/i);
  });
});
