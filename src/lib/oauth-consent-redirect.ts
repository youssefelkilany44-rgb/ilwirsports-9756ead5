/**
 * Redirect target handling for the MCP OAuth consent page (/.lovable/oauth/consent).
 *
 * The authorization server (Supabase Auth OAuth 2.1) returns `redirect_url`: the
 * client's REGISTERED callback with `code`/`state` (or `error`) appended. Desktop
 * MCP clients register custom schemes (e.g. `workbuddy-ai://…/oauth/callback`) or
 * loopback http callbacks, per RFC 8252.
 *
 * TanStack Router's `redirect({ href })` only allows http/https/mailto/tel and throws
 * "Redirect blocked: unsafe protocol" for anything else, so this target must be handed
 * straight to the browser. We still refuse script-capable and local-file schemes, and
 * protocol-relative or unparseable values.
 */
const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "vbscript:", "file:", "blob:", "about:"]);

export function isFollowableOAuthRedirect(target: unknown): target is string {
  if (typeof target !== "string") return false;
  const value = target.trim();
  if (!value || value.startsWith("//") || /[\u0000-\u001f\u007f\s]/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const scheme = url.protocol.toLowerCase();
  if (BLOCKED_SCHEMES.has(scheme)) return false;
  // RFC 3986 scheme grammar: ALPHA *( ALPHA / DIGIT / "+" / "-" / "." )
  return /^[a-z][a-z0-9+.-]*:$/.test(scheme);
}

/** Send the browser to the OAuth client's callback. Returns false if refused. */
export function followOAuthRedirect(target: unknown): boolean {
  if (!isFollowableOAuthRedirect(target)) return false;
  window.location.assign(target);
  return true;
}

/** Never equate a consent callback with an authenticated MCP tool call.
 * The client still needs to exchange the code and verify the resource binding.
 * Error callbacks must also return to the client, but must not claim success.
 */
export function classifyOAuthCallback(target: unknown): "approved" | "denied" | "invalid" {
  if (!isFollowableOAuthRedirect(target)) return "invalid";
  const query = new URL(target).searchParams;
  const codes = query.getAll("code");
  const errors = query.getAll("error");
  if (codes.length === 1 && codes[0] && errors.length === 0) return "approved";
  if (errors.length === 1 && errors[0] && codes.length === 0) return "denied";
  return "invalid";
}