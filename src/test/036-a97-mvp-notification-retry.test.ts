import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(p, "utf8");
const cron = read("src/routes/api/public/hooks/session-mvp-autoclose.ts");
const resolver = read("src/lib/session-wrapup.functions.ts");
const migration = read("supabase/migrations/20261113075500_spec036_mvp_winner_bell_idempotence.sql");
describe("Spec036 A97 — winner bell and push/email delivery recovery", () => {
  it("requires secret-authenticated cron, never reopens or rewrites award during reconciliation", () => {
    expect(cron).toContain("await requireCronAuth(ctx.request)");
    const recovery = cron.split("// Recovery: a committed winner award")[1];
    expect(recovery).toBeTruthy();
    expect(recovery).toContain("recentResolvedIso");
    expect(recovery).toContain('not("mvp_resolved_at", "is", null)');
    expect(recovery).toContain('not("mvp_user_id", "is", null)');
    expect(recovery).toContain('.limit(100)');
    expect(recovery).not.toContain('"award_xp"');
    expect(recovery).not.toContain('"session_mvp_votes"');
    expect(recovery).not.toContain('mvp_resolved_at:');
  });
  it("checks for existing bell and rereads a racing concurrent insertion", () => {
    const recovery = cron.split("// Recovery: a committed winner award")[1];
    expect(recovery).toContain('.from("notifications")');
    expect(recovery).toContain('.eq("type", "session_mvp_awarded")');
    expect(recovery).toContain(".eq(\"link\", bellLink)");
    expect(recovery).toContain("const created = await createBellNotification");
    expect(recovery).toContain("if (!created)");
    expect(recovery).toContain("if (!nowExists)");
    expect(cron).toContain("bellsRestored");
    expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS notifications_mvp_winner_unique");
    expect(migration).toContain("WHERE type = 'session_mvp_awarded' AND link IS NOT NULL");
    expect(migration).not.toContain("TRUNCATE");
    expect(migration).not.toContain("DELETE FROM");
  });
  it("resends only missing winner delivery history with a stable dedupe and correct event", () => {
    const recovery = cron.split("// Recovery: a committed winner award")[1];
    expect(recovery).toContain('.from("notification_history")');
    expect(recovery).toContain('.eq("dedupe_key", dedupeKey)');
    expect(recovery).toContain("if (!existingEvent)");
    expect(recovery).toContain('event: "session_mvp_awarded"');
    expect(recovery).toContain("const delivery = await notifyUsers");
    expect(recovery).toContain("if (delivery.failed > 0) reconciliationFailed++");
    expect(cron).toContain("status: healthy ? 200 : 503");
  });
  it("does not notify a left, kicked, or waitlisted participant of private recognition", () => {
    expect(resolver).toContain('.in("status", ["joined", "attended"])');
    expect(resolver).toContain("mvp_revealed:");
    expect(resolver).toContain('event: "session_mvp_awarded"');
    expect(resolver).toContain("createBellNotification");
  });
});
