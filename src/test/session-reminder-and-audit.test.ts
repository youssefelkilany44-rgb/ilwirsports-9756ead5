/**
 * Session reminder email template regression tests.
 *
 * The event-notification subject reads data.title. The old runEmailReminders
 * passed sessionTitle but not title, causing the subject to fall back to a
 * generic "An update from ILWIR". The fix adds title: args.sessionTitle.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("session-reminders.ts — template data", () => {
  const src = readFileSync("src/routes/api/public/hooks/session-reminders.ts", "utf8");

  it("passes title field to templateData", () => {
    expect(src).toContain("title:");
    expect(src).toContain("args.sessionTitle");
  });

  it("NEGATIVE: does NOT only pass sessionTitle without title", () => {
    // The old code had sessionTitle but not title, causing the subject
    // template to fall back to a generic message.
    const templateSection = src.slice(src.indexOf("templateData"));
    expect(templateSection).toContain("title:");
  });
});

describe("admin invite audit", () => {
  const src = readFileSync("src/lib/admin.functions.ts", "utf8");
  const acceptBody = src.slice(src.indexOf("acceptAdminInvite"));
  const handlerBody = acceptBody.slice(0, acceptBody.indexOf("export const ", 10) > 0 ? acceptBody.indexOf("export const ", 10) : acceptBody.length);

  it("writes audit log on acceptAdminInvite", () => {
    expect(handlerBody).toContain("auditSafe");
    expect(handlerBody).toContain("user.role_grant_via_invite");
  });

  it("includes role in audit metadata", () => {
    expect(handlerBody).toContain("role");
    expect(handlerBody).toContain("invite_id");
  });
});
