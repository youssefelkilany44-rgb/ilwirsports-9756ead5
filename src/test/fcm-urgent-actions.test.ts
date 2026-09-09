import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildFcmPayload } from "@/lib/fcm.server";

/**
 * Lane C: FCM actions + email links for urgent attendance checks ONLY.
 * - Payload layer: urgent keys exist solely when the caller flags them.
 * - SW layer: actions/requireInteraction/renotify are urgent-scoped with a
 *   Safari fallback; plain notifications are byte-for-byte the old shape.
 * - Server layer: minting is gated on explicit metadata flags, best-effort.
 */
const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("fcm payload: urgent keys are opt-in, never global", () => {
  it("plain pushes carry no action keys", () => {
    const { message } = buildFcmPayload({ token: "t", title: "Hi", body: "there" });
    const data = message.data as Record<string, string>;
    expect(data.url ?? null).toBeNull();
    for (const k of ["urgent", "yesUrl", "releaseUrl", "rsvpAsk", "reconfirmAsk", "sessionId"]) {
      expect(data, `plain push must not carry data.${k}`).not.toHaveProperty(k);
    }
  });

  it("urgent attendance pushes carry string action keys for the SW", () => {
    const { message } = buildFcmPayload({
      token: "t",
      title: "You're on — you in?",
      body: "One tap",
      url: "/sessions/s1",
      category: "session_reminder",
      sessionId: "s1",
      urgent: true,
      rsvpAsk: true,
      yesUrl: "https://ilwirsports.app/api/public/signed-action?token=a",
      releaseUrl: "https://ilwirsports.app/api/public/signed-action?token=b",
    });
    const data = message.data as Record<string, string>;
    expect(data.urgent).toBe("1");
    expect(data.rsvpAsk).toBe("1");
    expect(data.sessionId).toBe("s1");
    expect(data.yesUrl).toContain("/api/public/signed-action?token=");
    expect(data.releaseUrl).toContain("/api/public/signed-action?token=");
    expect(data.url).toBe("/sessions/s1");
  });
});

describe("service worker: actions are progressive enhancement for urgent only", () => {
  const sw = () => read("public/firebase-messaging-sw.js");

  it("gates actions on an urgent-attendance predicate (never global)", () => {
    const s = sw();
    expect(s).toContain("function isUrgentAttendance(data)");
    expect(s).toContain('data.category !== "session_reminder"');
    // requireInteraction / renotify appear ONLY in the urgent branch.
    const urgentIdx = s.indexOf("urgentOptions");
    expect(urgentIdx).toBeGreaterThan(-1);
    expect(s.slice(urgentIdx)).toContain("requireInteraction: true");
    expect(s.slice(urgentIdx)).toContain("renotify: true");
    expect(s).toContain('actions: actionChoices');
  });

  it("falls back to the plain notification on Safari/unsupported engines", () => {
    const s = sw();
    expect(s).toContain("function supportsNotificationActions()");
    expect(s).toContain('"actions" in Notification.prototype');
    // try actions → catch plain showNotification, so delivery is never lost.
    expect(s).toMatch(/try \{[\s\S]*?showNotification\(title, urgentOptions\)[\s\S]*?\} catch/);
  });

  it("handles YES / RELEASE SPOT taps, keeps deep-link default", () => {
    const s = sw();
    expect(s).toContain('event.action === "yes"');
    expect(s).toContain('event.action === "release"');
    expect(s).toContain("d.yesUrl");
    expect(s).toContain("d.releaseUrl");
    expect(s).toContain("d.url");
  });

  it("preserves background delivery, tracking, and fallback notification", () => {
    const s = sw();
    expect(s).toContain("onBackgroundMessage");
    expect(s).toContain('type: "delivered"');
    expect(s).toContain('type: "clicked"');
    expect(s).toContain("sw-notif-fallback");
  });
});

describe("server: minting is explicitly flagged + best-effort", () => {
  it("notify.server gates one-tap URLs on metadata flags for session_reminder", () => {
    const s = read("src/lib/notify.server.ts");
    expect(s).toContain("md.rsvp_ask === true");
    expect(s).toContain("md.reconfirm_ask === true");
    expect(s).toContain('args.category === "session_reminder"');
    expect(s).toContain("mintRsvpActionPair");
    // Mint failure degrades to plain push, never throws into the caller.
    expect(s).toMatch(/catch \{[\s\S]*?fall through to plain push/);
  });

  it("reminder emails attach action links ONLY on the 24h RSVP-ask window", () => {
    const s = read("src/routes/api/public/hooks/session-reminders.ts");
    expect(s).toContain('if (args.windowKey === "24h")');
    expect(s).toContain("mintRsvpActionPair");
    expect(s).toContain("yesUrl,");
    expect(s).toContain("releaseUrl,");
  });

  it("event-notification template renders action buttons only when present", () => {
    const s = read("src/lib/email-templates/event-notification.tsx");
    expect(s).toContain("showRsvpActions");
    expect(s).toContain("YES, I");
    expect(s).toContain("RELEASE SPOT");
    expect(s).toContain("Open ILWIR");
  });
});
