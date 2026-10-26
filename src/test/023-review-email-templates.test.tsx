import * as React from "react";
import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { reviewReminderMessage } from "@/lib/session-review/copy";
import { REVIEW_REMINDER_KINDS, type DueReminder, type ReviewReminderKind } from "@/lib/session-review/reminders";

const ORIGIN = "https://ilwirsports.app";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";
const NEW_TEMPLATES = ["session-review-host", "session-review-player", "session-review-headsup"] as const;
const PLACEHOLDER = /undefined|\bnull\b|NaN|\[object Object\]|\{\{|\}\}|\$\{/;
const EMOJI = /\p{Extended_Pictographic}/u;

function reminder(kind: ReviewReminderKind, over: Partial<DueReminder> = {}): DueReminder {
  const audience = kind.startsWith("host_") ? "host" : "player";
  return {
    kind,
    audience,
    sessionId: SESSION_ID,
    userId: audience === "host" ? "host-3" : "player-3",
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

async function renderKind(kind: ReviewReminderKind, over: Partial<DueReminder> = {}) {
  const message = reviewReminderMessage(reminder(kind, over), ORIGIN);
  const entry = TEMPLATES[message.templateName];
  const element = React.createElement(entry.component, message.templateData);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  return { message, entry, html, text };
}

describe("session review email templates: registration", () => {
  it.each(NEW_TEMPLATES)("registers %s in the template registry", (name) => {
    const entry = TEMPLATES[name];
    expect(entry, `${name} is not registered`).toBeTruthy();
    expect(typeof entry.component).toBe("function");
    expect(entry.subject).toBeTruthy();
  });

  it("gives every template a subject that names the session and carries no emoji", () => {
    for (const name of NEW_TEMPLATES) {
      const subject = TEMPLATES[name].subject;
      const value = typeof subject === "function" ? subject({ sessionTitle: "Saturday futsal" }) : subject;
      expect(value).toContain("Saturday futsal");
      expect(value).not.toMatch(EMOJI);
    }
  });
});

// The button each email leads with. Written out by hand so the test does not derive it from the code.
const EXPECTED_BUTTON: Record<ReviewReminderKind, string> = {
  host_headsup: `${ORIGIN}/sessions/${SESSION_ID}`,
  player_headsup: `${ORIGIN}/sessions/${SESSION_ID}`,
  host_share_prompt: `${ORIGIN}/sessions/${SESSION_ID}/review`,
  host_followup: `${ORIGIN}/sessions/${SESSION_ID}/review`,
  player_review_prompt: `${ORIGIN}/sessions/${SESSION_ID}/review`,
  player_final_reminder: `${ORIGIN}/sessions/${SESSION_ID}/review`,
};

describe("session review email templates: every reminder kind renders", () => {
  it.each(REVIEW_REMINDER_KINDS)("%s has the button link, a plain-text twin and no placeholders", async (kind) => {
    const { html, text } = await renderKind(kind);
    const link = EXPECTED_BUTTON[kind];

    expect(html).toContain(`href="${link}"`);
    expect(text).toContain(link);
    expect(html).not.toMatch(PLACEHOLDER);
    expect(text).not.toMatch(PLACEHOLDER);
    expect(text).not.toMatch(EMOJI);
  });

  it.each(REVIEW_REMINDER_KINDS)("%s carries no tracking pixel", async (kind) => {
    const { html } = await renderKind(kind);
    expect(html).not.toContain("<img");
    expect(html).not.toMatch(/tracking|pixel/i);
  });

  it("the host share block carries the one-line WhatsApp message and the review link", async () => {
    const { message, html, text } = await renderKind("host_share_prompt");
    const whatsapp = String(message.templateData.whatsappText);
    expect(whatsapp).not.toMatch(/[\r\n]/);
    expect(html).toContain(whatsapp.replace(/&/g, "&amp;"));
    expect(text).toContain(whatsapp);
    expect(text).toContain(`${ORIGIN}/sessions/${SESSION_ID}/review`);
  });

  it("the player review email points the single button at the review page", async () => {
    const { html } = await renderKind("player_review_prompt");
    expect(html).toContain(`href="${ORIGIN}/sessions/${SESSION_ID}/review"`);
    expect(html).toMatch(/XP/);
  });
});

describe("session review email templates: escaping", () => {
  it("escapes a session title that contains markup", async () => {
    const { html, text } = await renderKind("player_review_prompt", {
      sessionTitle: 'Futsal <img src=x onerror="alert(1)"> & friends',
    });
    expect(html).not.toContain('<img src=x onerror="alert(1)">');
    expect(html).toContain("&lt;img");
    expect(text).toContain("Futsal");
  });
});
