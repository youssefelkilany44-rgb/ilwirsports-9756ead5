/**
 * 026 T034 — never dead-end a player.
 *
 * A greeting, a thank-you or a question the assistant does not recognise all
 * end with the same three ways forward. They are deliberately the three things
 * a new player actually needs, not a menu of every tool the assistant has.
 *
 * Kept pure and separate from the pill so "how is everything" can be tested
 * against the real classifier without mounting the chat.
 */
import type { AskIntentKind } from "@/lib/ask-ilwir/intent";

/** The three ways forward after a conversational reply. */
export const NEVER_DEAD_END_CHIPS = ["Find a session", "My profile", "How check-in works"] as const;

/**
 * Chips are for conversational replies only. An action that already answered
 * with data (sessions found, profile shown) gets none — offering "Find a
 * session" right after listing sessions reads like the answer failed.
 */
export function chipsForIntent(kind: AskIntentKind): readonly string[] {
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
