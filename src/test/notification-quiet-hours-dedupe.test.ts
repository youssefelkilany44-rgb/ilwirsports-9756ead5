import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-030 / FR-003-030: notification quiet hours and dedupe contract", () => {
  const notifyServerSrc = readFileSync("src/lib/notify.server.ts", "utf8");
  const quietHoursSql = readFileSync(
    "supabase/migrations/20260823150000_notification_quiet_hours_kl_default.sql",
    "utf8",
  );

  it("notify.server.ts routes through single enqueue_notification RPC without parallel taxonomy", () => {
    expect(notifyServerSrc).toContain("export async function enqueueNotification");
    expect(notifyServerSrc).toContain('supabaseAdmin.rpc("enqueue_notification"');
    expect(notifyServerSrc).toContain("_dedup_key: args.dedupKey");
  });

  it("quiet hours migration uses KL timezone fallback and suppresses in quiet hours", () => {
    expect(quietHoursSql).toContain("COALESCE(pp.reminder_timezone, 'Asia/Kuala_Lumpur')");
    expect(quietHoursSql).toContain("skipped_reason, metadata)");
    expect(quietHoursSql).toContain("'quiet_hours'");
  });

  it("suppresses duplicate notifications based on dedup_key", () => {
    expect(quietHoursSql).toContain("IF _dedup_key IS NOT NULL THEN");
    expect(quietHoursSql).toContain("AND dedup_key = _dedup_key");
    expect(quietHoursSql).toContain("RETURN jsonb_build_object('sent', false, 'reason', 'duplicate');");
  });
});
