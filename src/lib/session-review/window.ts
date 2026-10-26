/**
 * Review window rules shared by the reminder planner, the email copy and the MCP tools.
 *
 * Pure: no imports, so it is safe in client and server code. The database and
 * `submit_session_review` own the real rule; this module mirrors it so every
 * surface tells the same story about when reviews open and close.
 */

/** Mirrors REVIEW_WINDOW_DAYS in src/lib/session-reviews.functions.ts (a test keeps them equal). */
export const REVIEW_WINDOW_DAYS = 14;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const REVIEW_WINDOW_MS = REVIEW_WINDOW_DAYS * MS_PER_DAY;

export const REVIEW_TIME_ZONE = "Asia/Kuala_Lumpur";

export type ReviewWindowState = "not_open" | "open" | "closed" | "cancelled";

export type ReviewWindow = {
  state: ReviewWindowState;
  /** The session end: reviews open at this instant. Null when the session has no end time. */
  opensAt: string | null;
  /** End plus the review window. Null when the session has no end time. */
  closesAt: string | null;
};

/**
 * Where a session stands in its review window at `now`.
 * Boundaries match reviewEligibility(): reviews open at the end (inclusive) and
 * close only after end + 14 days.
 */
export function reviewWindowFor(input: {
  endAt: string | null;
  status: string | null;
  now: Date;
}): ReviewWindow {
  if (input.status === "cancelled") return { state: "cancelled", opensAt: null, closesAt: null };
  const endMs = input.endAt ? Date.parse(input.endAt) : Number.NaN;
  if (!Number.isFinite(endMs)) return { state: "not_open", opensAt: null, closesAt: null };
  const closeMs = endMs + REVIEW_WINDOW_MS;
  const opensAt = new Date(endMs).toISOString();
  const closesAt = new Date(closeMs).toISOString();
  const now = input.now.getTime();
  if (now < endMs) return { state: "not_open", opensAt, closesAt };
  if (now > closeMs) return { state: "closed", opensAt, closesAt };
  return { state: "open", opensAt, closesAt };
}

const mytFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: REVIEW_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "7 Nov 2026, 18:00 MYT" for an ISO instant. Null when the instant does not parse. */
export function formatMytLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const parts: Record<string, string> = {};
  for (const part of mytFormatter.formatToParts(new Date(ms))) parts[part.type] = part.value;
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} MYT`;
}
