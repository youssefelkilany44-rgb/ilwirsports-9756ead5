/**
 * Spec 015 T062 / FR-F04 — join_session stable refusal codes.
 *
 * The RPC raises machine-readable codes instead of English sentences
 * (SESSION_CLOSED, SESSION_LOCKED, PHONE_REQUIRED, CATEGORY_RESTRICTED). The
 * server function must translate a code to our own copy — it must NEVER forward
 * the raw `error.message` for these refusals. Any other error keeps the caller's
 * existing handling.
 *
 * This module is intentionally dependency-free so it can be imported by the
 * server function (no client-only i18n import) and asserted directly in tests.
 */

export const JOIN_REFUSAL_CODES = [
  "SESSION_CLOSED",
  "SESSION_LOCKED",
  "PHONE_REQUIRED",
  "CATEGORY_RESTRICTED",
] as const;

export type JoinRefusalCode = (typeof JOIN_REFUSAL_CODES)[number];

/** i18n key per code — the client renders this; the server sends the English fallback. */
export const JOIN_REFUSAL_I18N_KEY: Record<JoinRefusalCode, string> = {
  SESSION_CLOSED: "sessions.join.closed",
  SESSION_LOCKED: "sessions.join.locked",
  PHONE_REQUIRED: "sessions.join.phoneRequired",
  CATEGORY_RESTRICTED: "sessions.join.categoryRestricted",
};

/** Server-safe English fallback, used only if the client has no translation. */
const JOIN_REFUSAL_MESSAGE: Record<JoinRefusalCode, string> = {
  SESSION_CLOSED: "This session is closed or has already ended.",
  SESSION_LOCKED: "The host has locked new joins for this session.",
  PHONE_REQUIRED: "Add your number before joining your first session.",
  CATEGORY_RESTRICTED:
    "This session is for a specific player category. Update your player category to join.",
};

export function isJoinRefusalCode(value: unknown): value is JoinRefusalCode {
  return typeof value === "string" && (JOIN_REFUSAL_CODES as readonly string[]).includes(value);
}

/**
 * The live join_session rebuilt by 2026120613* reverts to raising these English
 * sentences instead of the stable codes above (FR-F04 regression). Match them to
 * the same codes so the client keeps its actionable sheet instead of the generic
 * error. Ordered longest-first so a shorter phrase never wins over a longer one.
 */
const LEGACY_JOIN_REFUSAL_PHRASES: ReadonlyArray<readonly [string, JoinRefusalCode]> = [
  ["Add your number before joining your first session", "PHONE_REQUIRED"],
  ["Set your category in your profile to join this session", "CATEGORY_RESTRICTED"],
  ["This session has a player restriction", "CATEGORY_RESTRICTED"],
  ["Joins are locked for this session", "SESSION_LOCKED"],
  ["Session is closed or has ended", "SESSION_CLOSED"],
];

/** Detect a join refusal in raw RPC error text, by stable code or legacy sentence. */
export function matchJoinRefusalCode(raw: unknown): JoinRefusalCode | null {
  const text = rawText(raw);
  if (!text) return null;
  for (const code of JOIN_REFUSAL_CODES) {
    if (text.includes(code)) return code;
  }
  for (const [phrase, code] of LEGACY_JOIN_REFUSAL_PHRASES) {
    if (text.includes(phrase)) return code;
  }
  return null;
}

function rawText(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (raw instanceof Error) return raw.message ?? "";
  if (typeof raw === "object" && raw !== null) {
    return String((raw as { message?: unknown }).message ?? "");
  }
  return "";
}

/**
 * Detect a join refusal inside a raw RPC error message and return our own
 * `{ error, message }`. Returns `null` for anything else so the caller keeps its
 * existing behaviour — only the four refusals are ever re-copied.
 */
export function mapJoinRefusal(
  raw: unknown,
): { error: JoinRefusalCode; message: string } | null {
  const code = matchJoinRefusalCode(raw);
  return code ? { error: code, message: JOIN_REFUSAL_MESSAGE[code] } : null;
}
