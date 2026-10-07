/**
 * Phase D v4 A-01 — Google/Apple "sign-in didn't complete" (owner report
 * 2026-10-07, Android Chrome on ilwirsports.app).
 *
 * The Lovable OAuth broker (oauth.lovable.app) finishes the provider flow and
 * redirects to our /auth/callback with the Supabase tokens in the URL — in the
 * fragment (#access_token=…&refresh_token=…) or, on some broker versions, the
 * query string. supabase-js's automatic `detectSessionInUrl` only accepts an
 * implicit-grant URL that ALSO carries `expires_in` and `token_type`; the
 * broker sends just the two tokens, so supabase-js rejected it ("No session
 * defined in URL"), the callback waited 8 s and bounced to
 * /login?oauth_error=no_session — while the server had in fact created the
 * session (auth.sessions rows from the broker, user-agent Go-http-client).
 *
 * This reads the tokens ourselves and hands them to setSession, then scrubs
 * them from the address bar so they never linger in history.
 */
export type CallbackTokens = { access_token: string; refresh_token: string };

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
  // A JWT has three dot-separated base64url parts; refuse obvious junk.
  if (access_token.split(".").length !== 3) return null;
  return { access_token, refresh_token };
}

/** Remove token / OAuth params from the visible URL, keep `next`. */
export function scrubCallbackUrl(href: string): string {
  const url = new URL(href);
  for (const k of ["access_token", "refresh_token", "expires_in", "expires_at", "token_type", "provider_token", "provider_refresh_token", "state", "code"]) {
    url.searchParams.delete(k);
  }
  url.hash = "";
  return url.pathname + (url.search ? url.search : "");
}
