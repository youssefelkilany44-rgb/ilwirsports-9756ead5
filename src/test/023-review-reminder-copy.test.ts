import { describe, expect, it } from "vitest";
import {
  REVIEW_REMINDER_TEMPLATE,
  buildReviewWhatsAppMessage,
  reviewPagePath,
  reviewReminderMessage,
  sessionPagePath,
} from "@/lib/session-review/copy";
import { REVIEW_REMINDER_KINDS, type DueReminder, type ReviewReminderKind } from "@/lib/session-review/reminders";

const ORIGIN = "https://ilwirsports.app";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const EMOJI = /\p{Extended_Pictographic}/u;

function reminder(kind: ReviewReminderKind, over: Partial<DueReminder> = {}): DueReminder {
  const audience = kind.startsWith("host_") ? "host" : "player";
  return {
    kind,
    audience,
    sessionId: SESSION_ID,
    userId: audience === "host" ? "host-1" : "player-1",
    dedupeKey: `session_review_reminder:${kind}:${SESSION_ID}:x`,
    windowOpensAt: "2026-11-07T10:00:00.000Z",
    channels: { inApp: true, push: true, email: true },
    sessionTitle: "Saturday futsal",
    publicStory: true,
    sessionStartAt: "2026-11-07T10:00:00.000Z",
    sessionEndAt: "2026-11-07T12:00:00.000Z",
    ...over,
  };
}

describe("review reminder copy: links and templates", () => {
  it("builds the review page path with the session id", () => {
    expect(reviewPagePath(SESSION_ID)).toBe(`/sessions/${SESSION_ID}/review`);
    expect(sessionPagePath(SESSION_ID)).toBe(`/sessions/${SESSION_ID}`);
  });

  it("maps every reminder kind to one of the three email templates", () => {
    expect(REVIEW_REMINDER_TEMPLATE).toEqual({
      host_headsup: "session-review-headsup",
      player_headsup: "session-review-headsup",
      host_share_prompt: "session-review-host",
      host_followup: "session-review-host",
      player_review_prompt: "session-review-player",
      player_final_reminder: "session-review-player",
    });
    for (const kind of REVIEW_REMINDER_KINDS) {
      expect(reviewReminderMessage(reminder(kind), ORIGIN).templateName).toBe(REVIEW_REMINDER_TEMPLATE[kind]);
    }
  });

  it("sends players to the review page only once reviews can open", () => {
    expect(reviewReminderMessage(reminder("player_review_prompt"), ORIGIN).link).toBe(
      `/sessions/${SESSION_ID}/review`,
    );
    expect(reviewReminderMessage(reminder("player_final_reminder"), ORIGIN).link).toBe(
      `/sessions/${SESSION_ID}/review`,
    );
    // Before the session ends the review page only says reviews are not open yet, so the
    // pre-session email points at the session page instead.
    expect(reviewReminderMessage(reminder("player_headsup"), ORIGIN).link).toBe(`/sessions/${SESSION_ID}`);
  });

  it("gives the host the session page, where the share block lives", () => {
    expect(reviewReminderMessage(reminder("host_share_prompt"), ORIGIN).link).toBe(`/sessions/${SESSION_ID}`);
    expect(reviewReminderMessage(reminder("host_headsup"), ORIGIN).link).toBe(`/sessions/${SESSION_ID}`);
  });
});

describe("review reminder copy: the WhatsApp message", () => {
  it("is one line, asks for the review, names the link and says reviewing earns XP", () => {
    const message = buildReviewWhatsAppMessage({
      title: "Saturday futsal",
      reviewUrl: `${ORIGIN}/sessions/${SESSION_ID}/review`,
    });
    expect(message).not.toMatch(/[\r\n]/);
    expect(message).toContain("Saturday futsal");
    expect(message).toContain("Thanks for joining");
    expect(message).not.toContain("Thanks for playing");
    expect(message).toContain(`${ORIGIN}/sessions/${SESSION_ID}/review`);
    expect(message).toMatch(/review/i);
    expect(message).toContain("+40 attendance XP");
    expect(message).toContain("10 review XP");
    expect(message).toMatch(/not QR verification/i);
    expect(message).not.toMatch(EMOJI);
  });

  it("is attached to the host kinds and contains the same review link", () => {
    for (const kind of ["host_share_prompt", "host_followup"] as const) {
      const data = reviewReminderMessage(reminder(kind), ORIGIN).templateData;
      expect(data.reviewUrl).toBe(`${ORIGIN}/sessions/${SESSION_ID}/review`);
      expect(String(data.whatsappText)).toContain(`${ORIGIN}/sessions/${SESSION_ID}/review`);
    }
  });
});

describe("review reminder copy: wording", () => {
  it("never says undefined, null or NaN, and falls back to 'your session' when the title is blank", () => {
    for (const kind of REVIEW_REMINDER_KINDS) {
      const message = reviewReminderMessage(reminder(kind, { sessionTitle: "   " }), ORIGIN);
      // Check each value on its own: the JSON structure itself ends in "}}".
      const values = [
        message.title,
        message.body,
        message.link,
        message.templateName,
        ...Object.values(message.templateData),
      ];
      for (const value of values) {
        expect(value).not.toMatch(/undefined|\bnull\b|NaN|\[object Object\]|\{\{|\}\}/);
        expect(value).not.toMatch(EMOJI);
      }
      expect(JSON.stringify(message)).toContain("your session");
      expect(JSON.stringify(message)).not.toContain("   ");
    }
  });

  it("tells the host the link appears after the session, and only claims a story page for public sessions", () => {
    const publicCopy = reviewReminderMessage(reminder("host_headsup", { publicStory: true }), ORIGIN);
    const privateCopy = reviewReminderMessage(reminder("host_headsup", { publicStory: false }), ORIGIN);
    expect(JSON.stringify(publicCopy)).toContain("story page");
    expect(JSON.stringify(privateCopy)).not.toContain("story page");
    expect(publicCopy.body).toMatch(/after/i);
  });

  it("distinguishes review-attested community attendance from QR proof", () => {
    for (const kind of ["player_headsup", "player_review_prompt", "player_final_reminder"] as const) {
      const message = reviewReminderMessage(reminder(kind), ORIGIN);
      expect(`${message.title} ${message.body}`).toMatch(/attendance/i);
      expect(`${message.title} ${message.body}`).not.toMatch(/counts .*played/i);
    }
  });

  it("gives the in-app notification a title and body for every kind", () => {
    for (const kind of REVIEW_REMINDER_KINDS) {
      const message = reviewReminderMessage(reminder(kind), ORIGIN);
      expect(message.title.trim().length).toBeGreaterThan(0);
      expect(message.body.trim().length).toBeGreaterThan(0);
    }
  });
});
