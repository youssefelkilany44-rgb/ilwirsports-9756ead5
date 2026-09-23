/**
 * Spec 014 T-014-046 — guided support quick actions and the AI truth boundary.
 *
 * TWO SEPARATE JOBS, deliberately kept apart:
 *
 *  1. QUICK ACTIONS cut resolution time. Nine of them, as FD-6 specifies.
 *
 *  2. THE TRUTH BOUNDARY is the part that matters. An AI may triage and
 *     suggest. It may NEVER state payment, refund, order, delivery or
 *     membership state, because a confident wrong answer about someone's money
 *     destroys trust permanently and is worse than saying nothing.
 *
 * `authoritativeStateFrom` is the ONLY way a state value reaches the UI, and it
 * has exactly two honest outcomes: the real value from a real read, or an
 * explicit "could not load". There is deliberately no third outcome. This is
 * the 004 S-Z28 lesson — a failed `getMyStreak` read became the literal string
 * "free", and the user was told something confident and false.
 */

export type SupportActionId =
  | "order_status"
  | "payment"
  | "refund"
  | "sizing"
  | "delivery"
  | "membership"
  | "session"
  | "account"
  | "safety";

export type SupportQuickAction = {
  id: SupportActionId;
  labelKey: string;
  /** True when answering this action REQUIRES reading an authoritative record. */
  requiresAuthoritativeState: boolean;
  /** Optional seeded prompt text the user can edit before sending. */
  prompt?: string;
};

export const SUPPORT_QUICK_ACTIONS: readonly SupportQuickAction[] = [
  { id: "order_status", labelKey: "store.support.action.order_status", requiresAuthoritativeState: true },
  { id: "payment", labelKey: "store.support.action.payment", requiresAuthoritativeState: true },
  { id: "refund", labelKey: "store.support.action.refund", requiresAuthoritativeState: true },
  { id: "sizing", labelKey: "store.support.action.sizing", requiresAuthoritativeState: false },
  { id: "delivery", labelKey: "store.support.action.delivery", requiresAuthoritativeState: true },
  { id: "membership", labelKey: "store.support.action.membership", requiresAuthoritativeState: true },
  { id: "session", labelKey: "store.support.action.session", requiresAuthoritativeState: false },
  { id: "account", labelKey: "store.support.action.account", requiresAuthoritativeState: false },
  { id: "safety", labelKey: "store.support.action.safety", requiresAuthoritativeState: false },
] as const;

/** Derived, never duplicated — a second list would drift. */
export const SUPPORT_ACTION_KEYS: readonly string[] = SUPPORT_QUICK_ACTIONS.map((a) => a.labelKey);

/**
 * The result of asking for an authoritative value.
 *
 * `value`       — a real read returned a real value.
 * `unavailable` — the read failed, or returned nothing. SAY SO.
 *
 * There is intentionally no `default` variant.
 */
export type AuthoritativeState =
  | { kind: "value"; text: string }
  | { kind: "unavailable"; text: string };

const UNAVAILABLE_TEXT = "We couldn't load this right now. Please try again in a moment.";

/**
 * The single gate between a record read and the screen.
 *
 * A read that did not succeed NEVER becomes an answer. Note the second
 * condition: `loaded: true` with a null value is still unavailable — "loaded
 * but empty" is not "the answer is no". A refund that could not be read is not
 * the same as a refund that was denied.
 */
export function authoritativeStateFrom(
  _action: SupportActionId,
  read: { loaded: boolean; value: string | null },
): AuthoritativeState {
  if (!read.loaded) return { kind: "unavailable", text: UNAVAILABLE_TEXT };
  const v = read.value;
  if (v === null || v === undefined || String(v).trim() === "") {
    return { kind: "unavailable", text: UNAVAILABLE_TEXT };
  }
  return { kind: "value", text: String(v) };
}

/**
 * ADVISORY ONLY. Maps a customer's words to a likely action so the UI can
 * surface the right quick action.
 *
 * It returns an ACTION ID and nothing else. It does not read, infer, guess or
 * state any payment, refund, order, delivery or membership value — that is the
 * whole point of the boundary. Anything that needs state must call
 * `authoritativeStateFrom` with a real read.
 */
export function triageSupportText(text: string): SupportActionId | null {
  const t = text.toLowerCase();
  const has = (...words: string[]) => words.some((w) => t.includes(w));

  if (has("refund", "money back", "return my")) return "refund";
  if (has("payment", "card", "charged", "declined", "double charg")) return "payment";
  if (has("order", "tracking", "where is", "hasn't arrived", "hasnt arrived")) return "order_status";
  if (has("shipping", "delivery", "courier", "postage")) return "delivery";
  if (has("size", "sizing", "fit", "measurement", "too small", "too big")) return "sizing";
  if (has("membership", "subscription", "tier", "renew", "cancel my plan")) return "membership";
  if (has("session", "join", "qr", "attendance", "check in", "check-in")) return "session";
  if (has("safety", "harass", "abuse", "threat", "report")) return "safety";
  if (has("account", "login", "password", "sign in", "email address")) return "account";
  return null;
}
