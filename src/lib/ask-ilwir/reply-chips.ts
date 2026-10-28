/**
 * 026 T034 — never dead-end a player.
 *
 * A greeting, a thank-you or a question the assistant does not recognise all
 * end with the same three ways forward. They are deliberately the three things
 * a new player actually needs, not a menu of every tool the assistant has.
 *
 * Each chip is a **localised label plus a canonical English prompt**: the
 * classifier only understands English phrasings, so tapping the Arabic label
 * must still send "find a session" rather than the translated text.
 *
 * Kept pure and separate from the pill so "how is everything" can be tested
 * against the real classifier without mounting the chat.
 */
import type { AskIntentKind } from "@/lib/ask-ilwir/intent";

export type ReplyChip = {
  /** i18n key for the visible label. */
  labelKey: string;
  /** What gets sent; never localised. */
  prompt: string;
};

/** The three ways forward after a conversational reply. */
export const NEVER_DEAD_END_CHIPS: readonly ReplyChip[] = [
  { labelKey: "ask.chips.findSession", prompt: "find a session" },
  { labelKey: "ask.chips.myProfile", prompt: "show my profile" },
  { labelKey: "ask.chips.checkin", prompt: "how do I check in?" },
];

/**
 * Chips are for conversational replies only. An action that already answered
 * with data (sessions found, profile shown) gets none — offering "Find a
 * session" right after listing sessions reads like the answer failed.
 */
export function chipsForIntent(kind: AskIntentKind): readonly ReplyChip[] {
  switch (kind) {
    case "greeting":
    case "help":
    case "thanks":
    case "unknown":
      return NEVER_DEAD_END_CHIPS;
    default:
      return [];
  }
}
