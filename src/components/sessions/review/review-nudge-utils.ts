/**
 * Spec 023 RN-1b: pure helpers for the review nudge components. No React here, so each rule can be tested
 * without a render. Browser APIs are touched only inside the functions that need them, never at import time,
 * so server rendering stays safe.
 */
import type { Locale } from "@/lib/i18n";
import { DEFAULT_APP_TIMEZONE } from "@/lib/format-datetime";
import { APP_ORIGIN } from "@/lib/routes";
import { reviewWindowFor } from "@/lib/session-review/window";

export type ReviewNudgeTranslate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/**
 * The message the host shares to WhatsApp. It is built from i18n copy only. A blank title falls back to the
 * wording without a title, so the message never reads "playing ." with a gap.
 */
export function buildReviewShareMessage({
  title,
  url,
  t,
}: {
  title: string;
  url: string;
  t: ReviewNudgeTranslate;
}): string {
  const name = title.trim();
  return name
    ? t("sessions.reviewNudge.share.message", { title: name, url })
    : t("sessions.reviewNudge.share.messageNoTitle", { url });
}

/**
 * WhatsApp share link on the `whatsapp://` scheme (never `wa.me`, which 302s
 * to `api.whatsapp.com` and is refused inside the in-app webview).
 * `encodeURIComponent` keeps `&`, `#`, Arabic and spaces inside the one
 * `text` value.
 */
export function buildWhatsAppShareHref(message: string): string {
  return `whatsapp://send?text=${encodeURIComponent(message)}`;
}

function toCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/**
 * Progress counts from the real numbers only. Joined is a whole number of at least zero. Reviewed is at least
 * zero and never above joined, so the line can never read "3 of 2". Bad input counts as zero.
 */
export function reviewProgressCounts(
  joinedCount: number,
  reviewedCount: number | null,
): { joined: number; reviewed: number } {
  const joined = toCount(joinedCount);
  const reviewed = Math.min(toCount(reviewedCount ?? 0), joined);
  return { joined, reviewed };
}

function parseInstant(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * A session instant in Malaysia time, worded in the viewer's language, e.g. "Mon, 2 Nov, 8:00 PM GMT+8".
 * Latin digits are forced so Arabic and Urdu show the same numerals as the rest of the app. Returns an empty
 * string when the input is missing or invalid, so the caller can hide the line.
 */
export function formatReviewNudgeWhen(iso: string | null | undefined, locale: Locale): string {
  const date = parseInstant(iso);
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZone: DEFAULT_APP_TIMEZONE,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return "";
  }
}

/**
 * The router path for a same-origin review link, or null for anything else. A null result sends the caller to
 * a plain anchor (for http(s) links) or to no link at all (for anything unsafe).
 */
export function internalPathFor(url: string, origin: string): string | null {
  try {
    const target = new URL(url, origin);
    if (target.origin !== new URL(origin).origin) return null;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}

/** A review link the page may show: same-origin, or a plain http(s) address. Anything else shows no link. */
export function isShareableReviewUrl(url: string): boolean {
  if (!url) return false;
  if (internalPathFor(url, APP_ORIGIN) !== null) return true;
  return /^https?:\/\//i.test(url);
}

/** Uppercase tracking for Latin labels only. Arabic and Urdu join their letters, so letter-spacing would split them. */
export function capsLabel(rtl: boolean, tracking: string): string {
  return rtl ? "" : `uppercase ${tracking}`;
}

const DISMISSED = "dismissed";

/**
 * Storage key for the heads-up dismissal. It is kept per audience and per session start, so one session's
 * reminder never hides another session's, and a host's dismissal never hides a player's.
 */
export function reviewNudgeStorageKey(
  audience: "host" | "player",
  startsAt: string | null,
): string {
  return `ilwir:review-nudge:v1:${audience}:${startsAt ?? "undated"}`;
}

/** Reads the dismissal. Storage can be blocked, missing or throwing, so every read is guarded. */
export function readReviewNudgeDismissed(key: string): boolean {
  try {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(key) === DISMISSED;
  } catch {
    return false;
  }
}

/** Remembers the dismissal on this device. If storage is blocked the card still hides for this visit. */
export function writeReviewNudgeDismissed(key: string): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, DISMISSED);
  } catch {
    // Not remembered on this device. The caller still hides the card for this visit.
  }
}

/**
 * Copies text to the clipboard. It tries the Clipboard API first, then a hidden textarea with execCommand.
 * Resolves false when both fail, so the caller can ask the viewer to select the visible link instead.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the selection-based copy below.
    }
  }
  return copyWithSelection(text);
}

function copyWithSelection(text: string): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") return false;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.setAttribute("aria-hidden", "true");
  field.style.position = "fixed";
  field.style.top = "0";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
  }
}

export type ReviewCardKind = "heads-up-host" | "heads-up-player" | "host-share" | "player-cta";

export type ReviewCardsInput = {
  /** Current epoch milliseconds. Passed in so the rule stays pure and testable. */
  now: number;
  /** The viewer is the session host. */
  isHost: boolean;
  /** The viewer's seat on the roster: joined or attended count as played; waitlist, guest and non-members do not. */
  membership: "joined" | "attended" | "waitlist" | "guest" | null;
  /** The viewer has already reviewed this session. */
  reviewed: boolean;
  /** Server-calculated eligibility; fail closed when the read failed or review is refused. */
  canReview: boolean;
  /** Session status. A cancelled session shows no review cards. */
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  clockReady?: boolean;
  /** The session's review link. Empty or unsafe links show no card. */
  reviewUrl: string;
};

/**
 * Which RV3 review card, if any, the viewer sees. Pure: no network, no clock of its own.
 * Before the end: the host gets the heads-up; a joined or attended player gets the player heads-up.
 * After the end, while the window is open: the host gets the share card; a joined or attended player
 * who has not reviewed gets the CTA. Waitlist, guests, non-members and cancelled sessions get nothing.
 * The persisted end timestamp and shared reviewWindowFor rule are authoritative; no end-time fallback is used.
 */
export function reviewCardsFor(input: ReviewCardsInput): ReviewCardKind[] {
  if (input.clockReady === false || !(input.status === "scheduled" || input.status === "live" || input.status === "completed")) return [];
  if (!isShareableReviewUrl(input.reviewUrl) || !Number.isFinite(input.now)) return [];

  // Use only the session's persisted end_at. The review RPC has no start+3h fallback,
  // so showing an after-session action on that synthetic boundary would be misleading.
  const end = parseInstant(input.endsAt);
  if (!end) return [];
  const window = reviewWindowFor({
    endAt: end.toISOString(),
    status: input.status,
    now: new Date(input.now),
  });
  if (window.state === "cancelled" || window.state === "closed") return [];

  const played = input.membership === "joined" || input.membership === "attended";
  if (window.state === "not_open") {
    if (input.status === "completed") return [];
    if (input.isHost) return ["heads-up-host"];
    if (played) return ["heads-up-player"];
    return [];
  }

  if (input.isHost) return ["host-share"];
  if (played && input.canReview && !input.reviewed) return ["player-cta"];
  return [];
}
