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
