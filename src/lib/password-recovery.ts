/**
 * Pure parsing helpers for auth redirect URLs that carry one-time credentials.
 *
 * Supabase can land on /auth/callback or /reset-password with:
 *  - implicit flow: `#access_token=...&refresh_token=...&type=...`
 *  - PKCE flow:     `?code=...`
 *  - token-hash:    `?token_hash=...&type=recovery|signup|magiclink`
 *  - or an error:   `#error=access_denied&error_code=otp_expired` / `?error=...`
 *
 * Kept free of Supabase imports so the pages react deterministically even if
 * the SDK already consumed or cleared the URL, and vitest can cover them.
 */

export type CallbackLink =
  | { kind: "tokens"; accessToken: string; refreshToken: string; type: string }
  | { kind: "code"; code: string }
  | { kind: "token_hash"; tokenHash: string; type: string }
  | { kind: "error"; code: string; description: string }
  | { kind: "none" };

export type RecoveryLink = CallbackLink;
export type RecoveryErrorKind = "expired" | "cancelled" | "failed";

export const RECOVERY_EXPIRED_MESSAGE =
  "This link has expired or has already been used. Request a new link and try again.";
export const RECOVERY_MISSING_MESSAGE =
  "Open the reset link from your email, or request a new link to set your password.";
export const RECOVERY_FAILED_MESSAGE =
  "We couldn't verify this reset link. It may have expired or already been used. Request a new link to continue.";

const AUTH_PARAM_NAMES = [
  "code",
  "token_hash",
  "type",
  "error",
  "error_code",
  "error_description",
  "access_token",
  "refresh_token",
  "expires_in",
  "expires_at",
  "token_type",
  "provider_token",
  "provider_refresh_token",
  "sb",
] as const;

function readParams(href: string): URLSearchParams {
  const merged = new URLSearchParams();
  const addFrom = (raw: string) => {
    if (!raw) return;
    try {
      new URLSearchParams(raw).forEach((value, key) => merged.set(key, value));
    } catch {
      /* malformed half - ignore */
    }
  };

  let query = "";
  let hash = "";
  try {
    const url = new URL(href, "https://ilwirsports.app");
    query = url.search.replace(/^\?/, "");
    hash = url.hash.replace(/^#/, "");
  } catch {
    const [beforeHash, afterHash = ""] = href.split("#");
    const qIndex = beforeHash.indexOf("?");
    query = qIndex >= 0 ? beforeHash.slice(qIndex + 1) : "";
    hash = afterHash;
  }

  // Fragment first, query second (query wins on collisions, like supabase-js).
  addFrom(hash);
  addFrom(query);
  return merged;
}

export function readCallbackLink(href: string): CallbackLink {
  const params = readParams(href);
  const errorCode = params.get("error_code") ?? params.get("error") ?? "";
  const errorDescription = params.get("error_description") ?? "";
  if (errorCode || errorDescription) {
    return { kind: "error", code: errorCode || "unknown", description: errorDescription };
  }

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (accessToken && refreshToken) {
    return { kind: "tokens", accessToken, refreshToken, type: params.get("type") ?? "" };
  }

  const tokenHash = params.get("token_hash");
  if (tokenHash) {
    return { kind: "token_hash", tokenHash, type: params.get("type") ?? "recovery" };
  }

  const code = params.get("code");
  if (code) {
    return { kind: "code", code };
  }

  return { kind: "none" };
}

export function readRecoveryLink(href: string): RecoveryLink {
  return readCallbackLink(href);
}

export function classifyRecoveryError(input: {
  code?: string | null;
  description?: string | null;
}): RecoveryErrorKind {
  const code = (input.code ?? "").trim().toLowerCase();
  const desc = (input.description ?? "").trim().toLowerCase();
  if (
    code === "otp_expired" ||
    /expired|already used|already been used|invalid or has expired|link is invalid/.test(desc)
  ) {
    return "expired";
  }
  if (code === "access_denied" || /cancel|denied/.test(desc)) {
    return "cancelled";
  }
  return "failed";
}

/** Same-origin path with every auth credential removed from query and hash. */
export function scrubRecoveryParams(href: string): string {
  try {
    const url = new URL(href);
    for (const name of AUTH_PARAM_NAMES) {
      url.searchParams.delete(name);
    }
    url.hash = "";
    return `${url.pathname}${url.search}`;
  } catch {
    return "/";
  }
}

export function classifyAuthLinkError(error: {
  message?: string | null;
  code?: string | null;
  status?: number | null;
} | null | undefined): { kind: "expired" | "network" | "invalid"; message: string; terminal: boolean } {
  const message = (error?.message ?? "").toLowerCase();
  const code = (error?.code ?? "").toLowerCase();
  const status = error?.status ?? 0;
  if (status === 429 || /rate limit|too many/.test(message)) {
    return {
      kind: "invalid",
      terminal: false,
      message: "Too many attempts. Wait a minute, then try again.",
    };
  }
  if (/expired|already|used|not found|invalid or has expired/.test(message) || code === "otp_expired") {
    return { kind: "expired", terminal: true, message: RECOVERY_EXPIRED_MESSAGE };
  }
  if (/failed to fetch|network|offline|timeout/.test(message) || status >= 500) {
    return {
      kind: "network",
      terminal: false,
      message: "Couldn't reach the sign-in service. Check your connection and try again.",
    };
  }
  return { kind: "invalid", terminal: false, message: RECOVERY_FAILED_MESSAGE };
}
