/**
 * Plain-language mapping for every refusal the session-create server path can
 * raise before a session is committed. Pure on purpose: the create screen
 * renders the result at the Create button, and the mapping is unit-testable.
 *
 * `null` means the message is NOT a known pre-commit refusal. The caller must
 * then keep its "outcome unknown" handling and never invite a second create.
 */
import { FREE_LIMITS } from "@/lib/membership-perks";
import { PAID_SESSION_NEEDS_QR_MESSAGE } from "@/lib/session-payment-rules";
import { splitQrPreflightFeedback } from "@/lib/sessions/split-halves-qr-feedback";

export type CreateRefusalAction = "membership" | "sign_in";

export type CreateRefusal = {
  /** Stable code for tests and diagnostics; never shown to the host. */
  code: string;
  /** i18n key for the sentence shown to the host. */
  messageKey?: string;
  params?: Record<string, string | number>;
  /** Existing host-facing sentence reused verbatim when no key exists. */
  literal?: string;
  action?: CreateRefusalAction;
};

const SPLIT_QR_CODES = [
  "SPLIT_HALVES_QR_UNTRUSTED",
  "SPLIT_HALVES_QR_UNREADABLE",
  "SPLIT_HALVES_QR_NOT_REUSABLE",
  "SPLIT_HALVES_QR_STORAGE_UNAVAILABLE",
  "SPLIT_HALVES_QR_SERVER_UNAVAILABLE",
  "SPLIT_HALVES_QR_IMAGE_TOO_LARGE",
] as const;

const K = "sessions.create.refusal.";

/** Exact code, followed by end of text, whitespace or a colon. */
function hasCode(message: string, code: string): boolean {
  if (!message.startsWith(code)) return false;
  const next = message.charAt(code.length);
  return next === "" || next === ":" || /\s/.test(next);
}

/** The input validator rejects with a JSON list of issues, before the handler runs. */
function validationIssuePaths(message: string): string[] | null {
  if (!message.startsWith("[")) return null;
  try {
    const parsed: unknown = JSON.parse(message);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const paths: string[] = [];
    for (const issue of parsed) {
      if (!issue || typeof issue !== "object") return null;
      const record = issue as Record<string, unknown>;
      if (typeof record["message"] !== "string" || !Array.isArray(record["path"])) return null;
      paths.push(String((record["path"] as unknown[])[0] ?? ""));
    }
    return paths;
  } catch {
    return null;
  }
}

export function classifyCreateRefusal(rawMessage: string): CreateRefusal | null {
  const message = String(rawMessage ?? "").trim();
  if (!message) return null;

  if (message.startsWith("MEMBERSHIP_REQUIRED:")) {
    const perk = message.split(":")[1] ?? "";
    if (perk === "host.unlimited") {
      return {
        code: "MEMBERSHIP_REQUIRED:host.unlimited",
        messageKey: K + "membership",
        params: { max: FREE_LIMITS.hostActiveMax },
        action: "membership",
      };
    }
    return { code: "MEMBERSHIP_REQUIRED", messageKey: K + "membershipOther", action: "membership" };
  }
  if (message.startsWith("MEMBERSHIP_RESOLUTION_FAILED:") || message.startsWith("Membership resolution failed:")) {
    return { code: "MEMBERSHIP_RESOLUTION_FAILED", messageKey: K + "membershipUnverified" };
  }
  if (hasCode(message, "HOST_CAP_BUSY_RETRY")) {
    return { code: "HOST_CAP_BUSY_RETRY", messageKey: K + "busy" };
  }
  if (hasCode(message, "HOST_CAP_READ_COMMITTED_REQUIRED")) {
    return { code: "HOST_CAP_READ_COMMITTED_REQUIRED", messageKey: K + "serverCheck" };
  }
  if (message === "Session capacity is unavailable") {
    return { code: "SESSION_CAPACITY_UNAVAILABLE", messageKey: K + "serverCheck" };
  }

  if (message.startsWith("SPLIT_HALVES_NOT_RELEASED:")) {
    return { code: "SPLIT_HALVES_NOT_RELEASED", messageKey: K + "splitNotReleased" };
  }
  if (message.startsWith("SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED:")) {
    return { code: "SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED", messageKey: "sessions.create.err.splitMixedPricing" };
  }
  if (message.startsWith("SPLIT_HALVES_HOSTING_DISABLED:")) {
    return { code: "SPLIT_HALVES_HOSTING_DISABLED", messageKey: "sessions.create.err.splitHidden" };
  }
  if (message.startsWith("SPLIT_HALVES_PRICE_MISMATCH:")) {
    return { code: "SPLIT_HALVES_PRICE_MISMATCH", messageKey: K + "splitPrice" };
  }
  if (message.startsWith("SPLIT_HALVES_SERIES_PENDING:")) {
    return { code: "SPLIT_HALVES_SERIES_PENDING", messageKey: "sessions.create.err.splitRecurring" };
  }
  if (hasCode(message, "SPLIT_HALVES_INVALID_CONFIG")) {
    return { code: "SPLIT_HALVES_INVALID_CONFIG", messageKey: K + "splitConfig" };
  }
  for (const code of SPLIT_QR_CODES) {
    if (message.startsWith(code + ":")) {
      return { code, literal: splitQrPreflightFeedback(code).message };
    }
  }
  if (hasCode(message, "SPLIT_HALVES_QR_ATTESTATION_REQUIRED")) {
    return { code: "SPLIT_HALVES_QR_ATTESTATION_REQUIRED", messageKey: "sessions.create.err.paymentVerify" };
  }
  if (message.startsWith("SPLIT_HALVES_ATTESTATION_INPUT_INVALID")) {
    return { code: "SPLIT_HALVES_ATTESTATION_INPUT_INVALID", messageKey: "sessions.create.err.paymentVerify" };
  }
  if (message.startsWith("SPLIT_HALVES_ATTESTATION_UNAVAILABLE")) {
    return { code: "SPLIT_HALVES_ATTESTATION_UNAVAILABLE", messageKey: "sessions.create.err.paymentVerify" };
  }

  if (message.startsWith("Invalid sport settings:")) {
    const detail = message.slice("Invalid sport settings:".length).trim();
    return detail
      ? { code: "INVALID_SPORT_SETTINGS", messageKey: K + "sportSettings", params: { detail } }
      : { code: "INVALID_SPORT_SETTINGS", messageKey: K + "invalidDetails" };
  }
  if (message === PAID_SESSION_NEEDS_QR_MESSAGE) {
    return { code: "PAID_SESSION_NEEDS_QR", literal: PAID_SESSION_NEEDS_QR_MESSAGE };
  }

  if (
    message.startsWith("A club challenge needs BOTH") ||
    message.startsWith("A club cannot challenge itself.") ||
    message.startsWith("Unknown club in challenge fixture.")
  ) {
    return { code: "CLUB_CHALLENGE_INVALID", messageKey: K + "clubFixture" };
  }
  if (
    message.startsWith("Only an owner or admin") ||
    message.startsWith("You can only assign sessions to clubs you own or admin.")
  ) {
    return { code: "CLUB_ROLE_REQUIRED", messageKey: K + "clubRole" };
  }

  if (/^(Not authenticated|UNAUTHORIZED|Unauthorized)(?:$|[\s:])/.test(message)) {
    return { code: "NOT_SIGNED_IN", messageKey: K + "signIn", action: "sign_in" };
  }

  const paths = validationIssuePaths(message);
  if (paths) {
    if (paths.includes("title")) return { code: "INVALID_INPUT:title", messageKey: K + "invalidTitle" };
    if (paths.includes("capacity")) return { code: "INVALID_INPUT:capacity", messageKey: K + "invalidCapacity" };
    if (paths.includes("fee_cents")) return { code: "INVALID_INPUT:fee_cents", messageKey: K + "invalidFee" };
    return { code: "INVALID_INPUT", messageKey: K + "invalidDetails" };
  }

  return null;
}

/** Resolve the sentence for a refusal using the screen's translator. */
export function createRefusalText(
  refusal: CreateRefusal,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (refusal.literal) return refusal.literal;
  return t(refusal.messageKey ?? K + "generic", refusal.params);
}
