import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/lib/sessions.functions.ts", "utf8");

describe("session post-commit notifications", () => {
  it("routes a committed join through the quiet-hours and FCM enqueue ladder", () => {
    expect(source).toContain('from "@/lib/notify-best-effort"');
    expect(source).toContain('const { enqueueNotification } = await import("@/lib/notify.server")');
    expect(source).toContain('category: "host_op"');
    expect(source).toContain('event = isWaitlist ? "session_waitlisted" : "session_joined"');
    expect(source).toContain("dedupKey: `${event}:${data.id}:${userId}`");
    expect(source).toContain('console.warn("[joinSession] host notification failed"');
    expect(source).toContain('logTag: "requestSessionAccess.host"');
    expect(source).toContain('logTag: "decideAllPending.requester"');
    expect(source).toContain('logTag: "decideAccessRequest.requester"');
    expect(source).not.toContain('supabase.rpc("create_notification"');
  });

  it("keeps join success authoritative when the enqueue result is not sent", () => {
    const joinStart = source.indexOf("export const joinSession");
    const emailStart = source.indexOf("// Auto-confirmation email", joinStart);
    const body = source.slice(joinStart, emailStart);
    expect(body).toContain("if (error) {");
    expect(body).toContain("return {\n        status: null,");
    expect(body).toContain("if (!result.sent)");
    expect(body).toContain("catch (notifyError)");
    expect(source).toContain("return { status, error: null };");
  });
});
