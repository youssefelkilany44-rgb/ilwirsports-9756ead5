/**
 * Emit a single analytics event whenever a server-fn / loader surfaces a
 * permission-denied (or related auth) error to the UI. Lets us chart how
 * often each 42501 sub-case fires and on which route over time.
 */
import { track } from "@/lib/analytics";
import { getFriendlyDataError } from "@/lib/data-errors";
import { sanitizeUrl } from "@/lib/dynamic-import-recovery";

/** Reduce a route string to `pathname` only and strip any query / hash so
 *  analytics never receives token-bearing URLs. */
function safeRoute(input: string | null | undefined): string | null {
  if (!input) return null;
  // Drop everything after the first `?` or `#`, then run through sanitizeUrl
  // as a belt-and-braces redaction in case the caller passed an absolute URL.
  const pathOnly = String(input).split(/[?#]/)[0];
  const sanitized = sanitizeUrl(pathOnly);
  if (!sanitized) return pathOnly || null;
  try {
    return new URL(sanitized, "http://x").pathname;
  } catch {
    return pathOnly || null;
  }
}

export function trackPermissionDenied(err: unknown, opts: { route?: string; resource?: string } = {}) {
  const f = getFriendlyDataError(err);
  if (f.code !== "PERMISSION_DENIED" && f.code !== "UNAUTHENTICATED") return;
  const rawRoute =
    opts.route ??
    (typeof window !== "undefined" ? window.location.pathname : null);
  const route = safeRoute(rawRoute);
  track("data_error.permission_denied", {
    code: f.code,
    intent: f.intent, // "login" | "join-club" | "host-only" | "contact-support" | "back"
    resource: opts.resource ?? f.resource ?? null,
    route,
    __dedupe_key: `${f.code}:${f.intent}:${route ?? ""}`,
    __dedupe_ms: 3000,
  });
}
