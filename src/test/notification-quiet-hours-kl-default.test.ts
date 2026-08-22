import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * enqueue_notification evaluates quiet hours in the recipient's timezone. The
 * fallback for users with no reminder_timezone set must be Asia/Kuala_Lumpur
 * (ILWIR's home market), NOT UTC — a UTC fallback shifts a KL user's quiet
 * hours by +8h. Static guard on the migration (SQL applies owner-side).
 */
const sql = readFileSync(
  "supabase/migrations/20260823150000_notification_quiet_hours_kl_default.sql",
  "utf8",
);

describe("quiet-hours timezone fallback → Asia/Kuala_Lumpur", () => {
  it("recreates enqueue_notification with the KL fallback", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.enqueue_notification");
    expect(sql).toContain("COALESCE(pp.reminder_timezone, 'Asia/Kuala_Lumpur')");
    expect(sql).toContain("AT TIME ZONE COALESCE(_tz,'Asia/Kuala_Lumpur')");
  });

  it("no longer falls back to UTC anywhere in the timezone logic", () => {
    expect(sql).not.toContain("reminder_timezone, 'UTC'");
    expect(sql).not.toContain("COALESCE(_tz,'UTC')");
  });

  it("preserves the midnight-wrap quiet-hours comparison", () => {
    expect(sql).toContain("_quiet_start < _quiet_end AND _local_time >= _quiet_start");
    expect(sql).toContain("_quiet_start > _quiet_end AND (_local_time >= _quiet_start OR");
  });
});
