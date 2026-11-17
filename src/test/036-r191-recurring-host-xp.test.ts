import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migration = (name: string) =>
  readFileSync(resolve(process.cwd(), "supabase", "migrations", name), "utf8");

describe("Spec036 R191 recurring session auto-host XP", () => {
  it("does not reward an automatically seated host as if they joined manually", () => {
    const sql = migration("20261118025000_spec036_r191_skip_auto_host_join_xp.sql");
    expect(sql).toContain("v_auto_host_child");
    expect(sql).toContain("s.parent_session_id IS NOT NULL");
    expect(sql).toContain("s.host_id = NEW.user_id");
    expect(sql).toContain("AND NOT v_auto_host_child");
    expect(sql).toContain("IF TG_OP = 'INSERT'");
    expect(sql).toContain("NEW.status = 'joined'");
  });
  it("preserves other real joins and QR-backed attendance for both INSERT and UPDATE", () => {
    const sql = migration("20261118025000_spec036_r191_skip_auto_host_join_xp.sql");
    expect(sql).toContain("PERFORM public.award_xp(NEW.user_id, 20, 'session_joined'");
    expect(sql).toContain("NEW.attended_at IS NOT NULL");
    expect(sql).toContain("OLD.attended_at IS NULL");
    expect(sql).toContain("'qr_backed'");
    expect(sql).toContain("RETURN NEW;");
  });
  it("also suppresses the +80 host award on generated children at the session trigger", () => {
    const sql = migration("20261118021500_spec036_r190_free_recurring_rollover.sql");
    expect(sql).toContain("IF NEW.parent_session_id IS NOT NULL THEN");
    expect(sql).toContain("PERFORM public.award_xp(NEW.host_id, 80");
  });
});
