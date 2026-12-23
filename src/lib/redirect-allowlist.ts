/**
 * Strict allowlist for post-auth redirect targets.
 *
 * We only ever follow an internal path the app itself controls. Anything
 * resembling an absolute URL, protocol-relative URL, backslash trick, or
 * whitespace-smuggled path is rejected and the caller falls back to "/".
 *
 * Centralising this guarantees /login (validateSearch) and /auth/callback
 * (post-PKCE redirect) agree on what "safe" means, and lets us unit-test
 * the edge cases without spinning up the router.
 */
export function isSafeInternalPath(input: unknown): input is string {
  if (typeof input !== "string") return false;
  if (input.length === 0 || input.length > 512) return false;
  // Must start with a single forward slash …
  if (!input.startsWith("/")) return false;
  // … and NOT be protocol-relative ("//evil.com").
  if (input.startsWith("//")) return false;
  // Reject backslash-prefixed and embedded backslashes (Windows-style smuggling).
  if (input.startsWith("/\\") || input.includes("\\")) return false;
  // Reject any whitespace (incl. CR/LF/TAB used for header/path smuggling).
  if (/\s/.test(input)) return false;
  // Reject anything that contains an explicit scheme.
  if (input.includes("://")) return false;
  // Reject control chars.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(input)) return false;
  return true;
}

export function safeRedirectOr(input: unknown, fallback = "/"): string {
  return isSafeInternalPath(input) ? input : fallback;
}

const LOGIN_PATH = "/login";
const MAX_REDIRECT_UNWRAP_DEPTH = 4;

function pathnameOf(path: string): string {
  return path.split(/[?#]/, 1)[0] ?? "";
}

function isLoginPath(path: string): boolean {
  const pathname = pathnameOf(path).replace(/\/+$/, "") || "/";
  return pathname.toLowerCase() === LOGIN_PATH;
}

/**
 * Sanitize a `?redirect=` destination on an auth page.
 *
 * Unlike `isSafeInternalPath`, this also rejects any destination that points
 * back at `/login`: redirecting to login from login is what produced the
 * double-encoded loop `/login?redirect=%2Flogin%3Fredirect%3D%252Fprofile`.
 * A nested `/login?redirect=<next>` is unwrapped to its inner destination so
 * the user still lands where they meant to go, and anything unsafe returns
 * null (callers omit the param or fall back to "/").
 */
export function sanitizeLoginRedirect(input: unknown): string | null {
  let candidate: unknown = input;
  for (let depth = 0; depth < MAX_REDIRECT_UNWRAP_DEPTH; depth++) {
    if (!isSafeInternalPath(candidate)) return null;
    if (!isLoginPath(candidate)) return candidate;
    const queryStart = candidate.indexOf("?");
    if (queryStart === -1) return null;
    const query = candidate.slice(queryStart + 1).split("#", 1)[0] ?? "";
    let inner: string | null = null;
    try {
      inner = new URLSearchParams(query).get("redirect");
    } catch {
      inner = null;
    }
    if (!inner || inner === candidate) return null;
    candidate = inner;
  }
  return null;
}

/**
 * Compose a same-origin redirect target from TanStack Router location parts.
 *
 * Root-cause guard for the production `[object Object]` onboarding redirect:
 * `location.search` is the PARSED search object (always truthy, `{}` when
 * empty), so `pathname + location.search` stringifies to
 * `/<path>[object Object]`. That corrupted-but-internal string PASSES
 * `isSafeInternalPath` and reaches the browser.
 *
 * This helper accepts ONLY the string forms (`searchStr` with leading `?`,
 * `hash` without leading `#`) and never coerces a non-string — an object in
 * any slot is ignored, never `String()`-ified. The composed target is gated
 * by `isSafeInternalPath` before return; anything abnormal falls back.
 */
export function buildInternalTarget(
  pathname: unknown,
  searchStr?: unknown,
  hash?: unknown,
  fallback = "/",
): string {
  const path = typeof pathname === "string" ? pathname : "";
  let out = path;
  if (typeof searchStr === "string" && searchStr.startsWith("?")) {
    out += searchStr;
  }
  if (typeof hash === "string" && hash.length > 0) {
    out += `#${hash}`;
  }
  return isSafeInternalPath(out) ? out : fallback;
}
