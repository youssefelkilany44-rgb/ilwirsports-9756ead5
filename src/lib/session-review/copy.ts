/**
 * Copy and links for session review reminders. Pure: the in-app notification,
 * the push text, the email template and its props all come from one place, so
 * the wording and the link cannot drift apart between channels.
 */
import { APP_ORIGIN } from "@/lib/routes";
import type { DueReminder, ReviewReminderKind } from "./reminders";
import { REVIEW_WINDOW_DAYS, REVIEW_WINDOW_MS, formatMytLabel } from "./window";

export type ReviewTemplateName =
  | "session-review-host"
  | "session-review-player"
  | "session-review-headsup";

export const REVIEW_REMINDER_TEMPLATE: Record<ReviewReminderKind, ReviewTemplateName> = {
  host_headsup: "session-review-headsup",
  player_headsup: "session-review-headsup",
  host_share_prompt: "session-review-host",
  host_followup: "session-review-host",
  player_review_prompt: "session-review-player",
  player_final_reminder: "session-review-player",
};

export function reviewPagePath(sessionId: string): string {
  return `/sessions/${encodeURIComponent(sessionId)}/review`;
}

export function sessionPagePath(sessionId: string): string {
  return `/sessions/${encodeURIComponent(sessionId)}`;
}

/** One line for WhatsApp: invite honest feedback without treating a review as attendance proof. */
export function buildReviewWhatsAppMessage(input: { title: string; reviewUrl: string }): string {
  const title = input.title.replace(/\s+/g, " ").trim() || "your session";
  return `Thanks for joining ${title}. Please leave your honest review here: ${input.reviewUrl}. If you joined as a non-host player, your review confirms attendance and earns +40 attendance XP plus 10 review XP. Guest feedback is welcome but does not award attendance.`;
}

export type ReviewReminderMessage = {
  /** Notification title (in-app and push). */
  title: string;
  /** Notification body (in-app and push). */
  body: string;
  /** In-app path the notification opens. */
  link: string;
  templateName: ReviewTemplateName;
  /** Props for the email template. Every value is a string; nothing is left undefined. */
  templateData: Record<string, string>;
};

export function reviewReminderMessage(
  reminder: DueReminder,
  origin: string = APP_ORIGIN,
): ReviewReminderMessage {
  const base = origin.replace(/\/+$/, "");
  const title = (reminder.sessionTitle ?? "").replace(/\s+/g, " ").trim() || "your session";
  const id = reminder.sessionId;
  const sessionUrl = `${base}${sessionPagePath(id)}`;
  const reviewUrl = `${base}${reviewPagePath(id)}`;
  const startsLabel = formatMytLabel(reminder.sessionStartAt);
  const startsLine = startsLabel ? `Starts ${startsLabel}.` : "";
  const closesLabel = reminder.sessionEndAt
    ? formatMytLabel(new Date(Date.parse(reminder.sessionEndAt) + REVIEW_WINDOW_MS).toISOString())
    : null;
  const closesLine = closesLabel ? `Reviews stay open until ${closesLabel}.` : "";
  const templateName = REVIEW_REMINDER_TEMPLATE[reminder.kind];

  switch (reminder.kind) {
    case "host_headsup": {
      const intro = reminder.publicStory
        ? `After ${title} ends, share the review link with your players. Reviews do not confirm attendance; they help build the session story page.`
        : `After ${title} ends, share the review link with your players. Reviews are feedback and do not verify attendance.`;
      return {
        title: "Reviews open after your session",
        body: intro,
        link: sessionPagePath(id),
        templateName,
        templateData: {
          sessionTitle: title,
          headline: "Reviews open after your session",
          intro,
          startsLine,
          ctaLabel: "Open the session",
          ctaUrl: sessionUrl,
        },
      };
    }
    case "player_headsup": {
      const intro =
        "Reviews open when the session ends. Reviews are separate from verified attendance and attendance XP.";
      return {
        title: `Review ${title} once it ends`,
        body: intro,
        link: sessionPagePath(id),
        templateName,
        templateData: {
          sessionTitle: title,
          headline: "Your review counts after the session",
          intro,
          startsLine,
          ctaLabel: "Open the session",
          ctaUrl: sessionUrl,
        },
      };
    }
    case "host_share_prompt": {
      const whatsappText = buildReviewWhatsAppMessage({ title, reviewUrl });
      return {
        title: "Send the review link to your players",
        body: `${title} has ended. Share the review link for honest feedback; attendance is verified separately.`,
        link: sessionPagePath(id),
        templateName,
        templateData: {
          sessionTitle: title,
          headline: "Send the review link to your players",
          intro: `${title} has ended and reviews are open. Share the link so each player can leave an honest review.`,
          reviewUrl,
          whatsappText,
        },
      };
    }
    case "host_followup": {
      const whatsappText = buildReviewWhatsAppMessage({ title, reviewUrl });
      const intro =
        "Fewer than half of your players have reviewed yet. Joined non-host player reviews confirm attendance and award +40 attendance XP automatically.";
      return {
        title: `Few reviews yet for ${title}`,
        body: intro,
        link: sessionPagePath(id),
        templateName,
        templateData: {
          sessionTitle: title,
          headline: `Few reviews yet for ${title}`,
          intro,
          reviewUrl,
          whatsappText,
        },
      };
    }
    case "player_review_prompt": {
      const intro =
        "Leave an honest review. Attendance and attendance XP require separate verification.";
      return {
        title: `How was ${title}?`,
        body: intro,
        link: reviewPagePath(id),
        templateName,
        templateData: {
          sessionTitle: title,
          headline: `How was ${title}?`,
          intro,
          reviewUrl,
          closesLine,
        },
      };
    }
    case "player_final_reminder": {
      const intro = `Reviews stay open for ${REVIEW_WINDOW_DAYS} days after the session ends. Feedback does not confirm attendance.`;
      return {
        title: `Last reminder: review ${title}`,
        body: intro,
        link: reviewPagePath(id),
        templateName,
        templateData: {
          sessionTitle: title,
          headline: `Last reminder: review ${title}`,
          intro,
          reviewUrl,
          closesLine,
        },
      };
    }
  }
}
