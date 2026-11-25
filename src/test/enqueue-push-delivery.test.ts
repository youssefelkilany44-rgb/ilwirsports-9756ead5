import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * enqueueNotification must ALSO deliver an FCM push when the RPC ladder
 * approves the send (sent:true). Previously it only wrote the in-app
 * `notifications` row and never buzzed a device, so session reminders /
 * weather alerts / host ops silently sat in the bell feed. Static guard
 * (the full send path is exercised by the admin test-notification flow).
 */
const src = readFileSync("src/lib/notify.server.ts", "utf8");
const reminders = readFileSync(
  "src/routes/api/public/hooks/session-reminders.ts",
  "utf8",
);

describe("enqueue path delivers a device push", () => {
  it("pushes to devices only after the RPC returns sent:true", () => {
    // the push helper is invoked inside the sent:true branch
    const sentBranch = src.slice(src.indexOf("if (row?.sent && row.notification_id)"));
    expect(sentBranch).toContain("pushEnqueuedToDevices");
    expect(src).toContain("async function pushEnqueuedToDevices");
  });

  it("skips work when FCM is not configured, and reads the user's tokens", () => {
    expect(src).toContain("fcmConfigStatus()");
    expect(src).toMatch(/from\("fcm_tokens"\)[\s\S]*\.eq\("user_id", args\.userId\)/);
    expect(src).toContain("sendFcmMessage(");
  });

  it("drops invalid tokens and never throws into the caller", () => {
    expect(src).toMatch(/invalidToken/);
    expect(src).toContain("cleanupRejectedFcmRegistration");
    expect(src).not.toMatch(/\.delete\(\)[\s\S]*\.in\("token",/);
    expect(src).toContain('logNotifyFailure("enqueue_push"');
  });

  it("session reminders route through enqueueNotification (now push-backed)", () => {
    expect(reminders).toContain("enqueueNotification");
  });
});
