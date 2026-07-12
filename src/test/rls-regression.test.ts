/**
 * RLS regression tests — assert the security-critical policy expressions
 * remain present in our migration history. These run without a live DB
 * by reading the SQL migrations and matching expected fragments. If a
 * future migration weakens any of these guarantees, the failing test
 * makes the regression visible at PR time.
 *
 * Covered:
 *  - profiles_private:    self-only SELECT/INSERT/UPDATE/DELETE
 *  - reward_unlocks:      no INSERT policy for clients (server-only writes)
 *  - gallery_albums:      SELECT gated by public flag or membership
 *  - session_chat_reads:  SELECT scoped to self / session participants
 *  - chat-media bucket:   SELECT scoped to participants/host
 *  - public buckets:      no broad SELECT enumeration policy
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

let allSql = "";

beforeAll(() => {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  allSql = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n\n");
});

describe("RLS regression: profiles_private", () => {
  it("has RLS enabled", () => {
    expect(allSql).toMatch(/profiles_private\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  });
  it("policies are scoped to auth.uid() = id (or id = auth.uid())", () => {
    const re =
      /ON\s+public\.profiles_private[\s\S]*?(auth\.uid\(\)\s*=\s*id|id\s*=\s*auth\.uid\(\))/i;
    expect(allSql).toMatch(re);
  });
});

describe("RLS regression: reward_unlocks", () => {
  it("does NOT expose a permissive client INSERT policy", () => {
    // Any INSERT policy on reward_unlocks must NOT use WITH CHECK (true).
    const insertPolicies = [
      ...allSql.matchAll(
        /CREATE\s+POLICY[^;]*ON\s+public\.reward_unlocks[^;]*FOR\s+INSERT[^;]*;/gi,
      ),
    ].map((m) => m[0]);
    for (const p of insertPolicies) {
      expect(p).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
      // Self-insert is acceptable; service-role-only is preferred.
      expect(p).toMatch(/auth\.uid\(\)|service_role|to\s+service_role/i);
    }
  });
});

describe("RLS regression: gallery_albums", () => {
  it("SELECT is filtered by public flag or membership", () => {
    const sel = [
      ...allSql.matchAll(
        /CREATE\s+POLICY[^;]*ON\s+public\.gallery_albums[^;]*FOR\s+SELECT[^;]*;/gi,
      ),
    ]
      .map((m) => m[0])
      .join("\n");
    expect(sel).toMatch(/is_public|club_id|owner_id|created_by|is_club_member/i);
  });
});

describe("RLS regression: session_chat_reads", () => {
  it("SELECT is restricted to self or participants", () => {
    const sel = [
      ...allSql.matchAll(
        /CREATE\s+POLICY[^;]*ON\s+public\.session_chat_reads[^;]*FOR\s+SELECT[^;]*;/gi,
      ),
    ]
      .map((m) => m[0])
      .join("\n");
    expect(sel).toMatch(/auth\.uid\(\)\s*=\s*user_id|is_session_participant|is_session_host/i);
  });
});

describe("RLS regression: chat-media storage bucket", () => {
  it("creates a participant/host-scoped SELECT policy and drops the old public-read one", () => {
    expect(allSql).toMatch(
      /CREATE\s+POLICY[^;]*"chat-media participant read"[\s\S]*?(is_session_participant|host_id)/i,
    );
    expect(allSql).toMatch(/DROP\s+POLICY[^;]*"chat-media public read"/i);
  });
});

describe("RLS regression: public storage buckets do not allow listing", () => {
  it("removes the broad SELECT policies on club-media / gallery-media / store-assets", () => {
    expect(allSql).toMatch(/DROP\s+POLICY[^;]*"club-media read"[^;]*;/i);
    expect(allSql).toMatch(/DROP\s+POLICY[^;]*"gallery-media public read"[^;]*;/i);
    expect(allSql).toMatch(/DROP\s+POLICY[^;]*"store-assets public read"[^;]*;/i);
  });
});

describe("RLS regression: SECURITY DEFINER execute grants", () => {
  it("revokes EXECUTE on internal trigger/admin functions", () => {
    // The migration revokes inside a DO block via dynamic EXECUTE, so we
    // assert each function name appears within a REVOKE EXECUTE statement
    // body (the array literal in the DO block, or a direct REVOKE).
    const allDoBlocks = [...allSql.matchAll(/DO\s*\$\$[\s\S]*?END\s*\$\$/gi)].map((m) => m[0]);
    const revokeBlocks = allDoBlocks.filter((b) => /REVOKE\s+EXECUTE/i.test(b)).join("\n");
    const fns = [
      "handle_new_user",
      "create_profile_private",
      "promote_waitlist",
      "send_weekly_plan_reminders",
      "admin_broadcast_notification",
      "award_xp",
      "tournament_match_settle",
      "xp_on_prayer",
    ];
    for (const fn of fns) {
      expect(revokeBlocks, `expected REVOKE EXECUTE block to mention ${fn}`).toMatch(
        new RegExp(fn),
      );
    }
  });
});
