/**
 * Emit a single analytics event whenever a server-fn / loader surfaces a
 * permission-denied (or related auth) error to the UI. Lets us chart how
 * often each 42501 sub-case fires and on which route over time.
 */
import { track } from "@/lib/analytics";
import { getFriendlyDataError } from "@/lib/data-errors";

export function trackPermissionDenied(err: unknown, opts: { route?: string; resource?: string } = {}) {
  const f = getFriendlyDataError(err);
  if (f.code !== "PERMISSION_DENIED" && f.code !== "UNAUTHENTICATED") return;
  const route =
    opts.route ??
    (typeof window !== "undefined" ? window.location.pathname : null);
  track("data_error.permission_denied", {
    code: f.code,
    intent: f.intent, // "login" | "join-club" | "host-only" | "contact-support" | "back"
    resource: opts.resource ?? f.resource ?? null,
    route,
    __dedupe_key: `${f.code}:${f.intent}:${route ?? ""}`,
    __dedupe_ms: 3000,
  });
}
