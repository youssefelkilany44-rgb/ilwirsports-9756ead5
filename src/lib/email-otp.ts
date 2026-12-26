/**
 * Pure helpers for passwordless email-code sign-in (OTP) on /login.
 */

export const OTP_LENGTH = 6;
export const OTP_MAX_VERIFY_ATTEMPTS = 5;
export const OTP_SEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_SENDS_PER_WINDOW = 5;
export const OTP_SEND_WINDOW_MS = 60 * 60 * 1000;

export type OtpSendLog = { last: number; times: number[] };

export type OtpErrorKind =
  | "expired"
  | "used"
  | "invalid"
  | "rate_limited"
  | "network"
  | "unknown";

export type OtpErrorInfo = {
  kind: OtpErrorKind;
  message: string;
  terminal: boolean;
};

export function sanitizeOtpInput(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D+/g, "").slice(0, OTP_LENGTH);
}

export function isCompleteOtp(raw: string | null | undefined): boolean {
  return sanitizeOtpInput(raw).length === OTP_LENGTH;
}

export function otpAttemptsRemaining(attempts: number): number {
  return Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - Math.max(0, Math.floor(attempts || 0)));
}

export function otpLocked(attempts: number): boolean {
  return otpAttemptsRemaining(attempts) === 0;
}

export function classifyOtpError(
  error: { message?: string | null; code?: string | null; status?: number | null } | null | undefined,
): OtpErrorInfo {
  const message = (error?.message ?? "").toLowerCase();
  const code = (error?.code ?? "").toLowerCase();
  const status = error?.status ?? 0;
  if (
    status === 429 ||
    code.includes("rate_limit") ||
    code.includes("over_request") ||
    code.includes("over_email") ||
    /rate limit|too many|security purposes/.test(message)
  ) {
    return {
      kind: "rate_limited",
      terminal: false,
      message: "Too many attempts. Wait a minute, then try again.",
    };
  }
  if (/expired/.test(message) || code === "otp_expired") {
    return {
      kind: "expired",
      terminal: true,
      message: "That code has expired. Request a new code.",
    };
  }
  if (/already|used/.test(message)) {
    return {
      kind: "used",
      terminal: true,
      message: "That code was already used. Request a new code.",
    };
  }
  if (/failed to fetch|network|load failed|offline|timeout/.test(message)) {
    return {
      kind: "network",
      terminal: false,
      message: "Couldn't reach the sign-in service. Check your connection and try again.",
    };
  }
  if (/invalid|incorrect|not found|does not match/.test(message) || code === "invalid_credentials") {
    return {
      kind: "invalid",
      terminal: false,
      message: "That code doesn't match. Check the 6 digits and try again.",
    };
  }
  return {
    kind: "unknown",
    terminal: false,
    message: "We couldn't verify that code. Try again.",
  };
}

function storageKey(email: string): string {
  return `ilwir:otp-send:${email.trim().toLowerCase()}`;
}

export function readOtpSendLog(email: string, now = Date.now()): OtpSendLog {
  if (typeof window === "undefined") return { last: 0, times: [] };
  try {
    const raw = localStorage.getItem(storageKey(email));
    if (!raw) return { last: 0, times: [] };
    const parsed = JSON.parse(raw) as Partial<OtpSendLog>;
    return {
      last: typeof parsed.last === "number" ? parsed.last : 0,
      times: Array.isArray(parsed.times)
        ? parsed.times.filter((t) => typeof t === "number" && now - t < OTP_SEND_WINDOW_MS)
        : [],
    };
  } catch {
    return { last: 0, times: [] };
  }
}

export function recordOtpSend(email: string, now = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    const log = readOtpSendLog(email, now);
    const next: OtpSendLog = {
      last: now,
      times: [...log.times.filter((t) => now - t < OTP_SEND_WINDOW_MS), now],
    };
    localStorage.setItem(storageKey(email), JSON.stringify(next));
  } catch {
    /* storage denied — server-side rate limits still apply */
  }
}

export function otpResendWaitSeconds(log: OtpSendLog, now = Date.now()): number {
  const elapsed = now - (log.last || 0);
  return Math.max(0, Math.ceil((OTP_SEND_COOLDOWN_SECONDS * 1000 - elapsed) / 1000));
}

export function otpQuotaReached(log: OtpSendLog, now = Date.now()): boolean {
  const recent = (log.times ?? []).filter((t) => now - t < OTP_SEND_WINDOW_MS);
  return recent.length >= OTP_MAX_SENDS_PER_WINDOW;
}
