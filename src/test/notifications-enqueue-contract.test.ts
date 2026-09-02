import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-030 / FR-003-030: notification enqueue contract and duplicate suppression", () => {
  const notifyServerSrc = readFileSync("src/lib/notify.server.ts", "utf8");
  const quietHoursSql = readFileSync(
    "supabase/migrations/20260823150000_notification_quiet_hours_kl_default.sql",
    "utf8",
  );

  it("notify.server.ts exposes single enqueueNotification path with dedupKey and priority", () => {
    expect(notifyServerSrc).toContain("export async function enqueueNotification");
    expect(notifyServerSrc).toContain("_dedup_key: args.dedupKey");
    expect(notifyServerSrc).toContain("_priority:");
    expect(notifyServerSrc).toContain("enqueue_notification");
  });

  it("quiet hours migration defaults timezone fallback to Asia/Kuala_Lumpur", () => {
    expect(quietHoursSql).toContain("COALESCE(pp.reminder_timezone, 'Asia/Kuala_Lumpur')");
    expect(quietHoursSql).not.toContain("COALESCE(pp.reminder_timezone, 'UTC')");
  });

  it("quiet hours migration implements duplicate suppression on dedup_key", () => {
    expect(quietHoursSql).toContain("IF _dedup_key IS NOT NULL THEN");
    expect(quietHoursSql).toContain("AND dedup_key = _dedup_key");
    expect(quietHoursSql).toContain("AND skipped_reason IS NULL;");
    expect(quietHoursSql).toContain("RETURN jsonb_build_object('sent', false, 'reason', 'duplicate');");
  });
});
