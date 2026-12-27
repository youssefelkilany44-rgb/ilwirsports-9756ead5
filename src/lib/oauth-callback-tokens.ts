/**
 * Reads the Supabase session tokens an OAuth / email-confirm / recovery
 * redirect leaves in the URL (fragment or query string).
 *
 * We read them ourselves and hand them to `setSession` so a sign-in does not
 * depend on supabase-js's URL auto-detection (which needs every implicit-grant
 * field to match and silently drops the session when one is missing).
 */
export type CallbackTokens = { access_token: string; refresh_token: string };

/** Access tokens are JWTs (`a.b.c`) or newer opaque `sb_` tokens. */
function looksLikeAccessToken(value: string): boolean {
  if (value.length < 16) return false;
  if (/\s/.test(value)) return false;
  // Classic JWTs have three base64url parts; newer opaque Supabase tokens
  // carry an `sb_` prefix. Anything else is refused as junk.
  return value.split(".").length === 3 || (value.startsWith("sb_") && value.length >= 24);
}

export function readCallbackTokens(href: string): CallbackTokens | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const query = url.searchParams;
  const pick = (k: string) => hash.get(k) || query.get(k) || "";
  const access_token = pick("access_token");
  const refresh_token = pick("refresh_token");
  if (!access_token || !refresh_token) return null;
  if (!looksLikeAccessToken(access_token)) return null;
  // Refresh tokens are opaque (e.g. `v1.<...>`), not JWTs or sb_ tokens, so
  // only reject whitespace/oversized junk here.
  if (/\s/.test(refresh_token) || refresh_token.length > 4096) return null;
  return { access_token, refresh_token };
}

/** Remove token / OAuth params from the visible URL, keep `next`. */
export function scrubCallbackUrl(href: string): string {
  const url = new URL(href);
  for (const k of ["access_token", "refresh_token", "expires_in", "expires_at", "token_type", "provider_token", "provider_refresh_token", "state", "code", "token_hash", "type", "sb"]) {
    url.searchParams.delete(k);
  }
  url.hash = "";
  return url.pathname + (url.search ? url.search : "");
}
