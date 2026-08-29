/**
 * What the companion thinks you asked.
 *
 * This lived as an inline `useCallback` inside FloatingAskPill, which made it
 * untestable and let a hole sit in plain sight: the router recognised the
 * literal string "how do i" and nothing else. A player typing "How i book
 * session" — no "do" — fell through every rule to the catch-all and got
 * "I didn't catch that", which is the single most common question a new player
 * asks, answered with a shrug.
 *
 * Two things were wrong and both are fixed here:
 *
 *  1. Only one phrasing of the question was understood. Real people type
 *     "how i", "how to", "how can i", "how du i". The lead-in is matched as a
 *     family now, not as one string.
 *  2. Booking had no vocabulary at all. "book", "join", "rsvp", "sign up",
 *     "reserve" appeared nowhere in the router, even though the walkthrough
 *     it should open (`join_session`) already existed and was only ever
 *     reached by accident, as the fallback of an unrelated branch.
 *
 * Rule order is load-bearing and deliberately unchanged: "show me a session"
 * must still list sessions rather than open a tutorial about them.
 */

export type AskIntentKind =
  | "empty"
  | "greeting"
  | "help"
  | "thanks"
  | "action"
  | "tour"
  | "deen"
  | "store"
  | "checkin"
  | "unknown";

export type AskIntent = {
  kind: AskIntentKind;
  action?: string;
  input?: any;
  tourTarget?: string;
};

/**
 * "how do i" / "how i" / "how to" / "how can i" / "where do i" …
 * The verb after "how" is optional because plenty of people leave it out.
 */
const HOW_TO_LEAD = /\b(?:how|where)\s+(?:do|does|did|can|could|should|would|to|i|you|we|u)\b/;

/** Asking to get INTO a session, however it is phrased. */
const BOOKING = /\b(?:book|booking|join|joining|rsvp|reserve|register|sign\s?up|take part|attend)\b/;

/** Picks which walkthrough answers the question. */
export function tourTargetFor(p: string): string {
  if (/store|boost/.test(p)) return "update_profile";
  if (/prayer|mosque|qibla/.test(p)) return "find_mosque";
  if (/profile|phone/.test(p)) return "update_profile";
  if (/check.?in|qr|scan/.test(p)) return "check_in_qr";
  if (/create|host|organi[sz]e/.test(p)) return "create_session";
  return "join_session";
}

export function classifyAsk(prompt: string): AskIntent {
  const p = (prompt ?? "").toLowerCase().trim();
  if (!p) return { kind: "empty" };
  if (/^(hi|hello|hey|salam|assalam|as-salam|salaam)\b/.test(p)) return { kind: "greeting" };
  if (/^(what|help|what can you do|who are you)\b/.test(p) || p === "?") return { kind: "help" };
  if (/^(thanks|thank you|shukran|jazakallah)\b/.test(p)) return { kind: "thanks" };

  // Listing sessions stays ahead of the tutorials: "show me a session" wants
  // sessions, not a lesson about them.
  if (/(find|show|any).*(session|match|game|play)/.test(p) || /session.*(near|today|tonight)/.test(p)) {
    const cityMatch = p.match(/\bin\s+([a-z\s]{2,30})$/);
    return {
      kind: "action",
      action: "find_sessions",
      input: { city: cityMatch?.[1]?.trim(), limit: 5 },
    };
  }
  if (/(my|show).*(profile|xp|level|tier|barakah)/.test(p) || p === "profile") {
    return { kind: "action", action: "my_profile_summary", input: {} };
  }
  if (/(walk|guide|tour|show me)/.test(p) || HOW_TO_LEAD.test(p) || BOOKING.test(p)) {
    return { kind: "tour", tourTarget: tourTargetFor(p) };
  }
  if (/(mosque|qibla|prayer|maghrib|fajr|isha|zuhr|asr)/.test(p)) return { kind: "deen" };
  if (/(order|receipt|store|boost)/.test(p)) return { kind: "store" };
  if (/(check ?in|qr|scan)/.test(p)) return { kind: "checkin" };
  return { kind: "unknown", input: p };
}
