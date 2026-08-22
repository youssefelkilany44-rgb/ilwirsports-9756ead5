import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * A DM sender must not be able to UPDATE their message's thread_id into a thread
 * they are not part of (message injection). The UPDATE policy must mirror the
 * INSERT policy's is_dm_participant guard in BOTH USING and WITH CHECK.
 */
const sql = readFileSync(
  "supabase/migrations/20260823153000_dm_message_update_thread_guard.sql",
  "utf8",
);

describe("dm_messages UPDATE thread guard", () => {
  it("recreates the update policy", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "dm_messages update own" ON public.dm_messages');
    expect(sql).toMatch(/CREATE POLICY "dm_messages update own"[\s\S]*FOR UPDATE TO authenticated/);
  });

  it("requires is_dm_participant in USING (current thread) and WITH CHECK (resulting thread)", () => {
    const using = sql.slice(sql.indexOf("USING ("), sql.indexOf("WITH CHECK ("));
    const check = sql.slice(sql.indexOf("WITH CHECK ("));
    expect(using).toContain("is_dm_participant(thread_id, auth.uid())");
    expect(check).toContain("is_dm_participant(thread_id, auth.uid())");
  });

  it("keeps the sender + admin conditions", () => {
    expect(sql).toContain("sender_id = auth.uid()");
    expect(sql).toContain("has_role(auth.uid(), 'admin'::public.app_role)");
  });
});
