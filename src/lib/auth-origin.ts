/**
 * Canonical origin for ILWIR auth email links.
 *
 * Auth emails (password reset, verification, etc.) embed a link the user
 * opens later, in a different tab/device. If we use `window.location.origin`
 * those links inherit the ephemeral Lovable preview domain
 * (e.g. id-preview--…lovable.app), which looks unbranded ("lovable") and can
 * 404 once the preview rotates. Pin them to the branded production domain so
 * recipients always see and land on ilwirsports.app.
 *
 * Local development still uses the live origin so dev testing works.
 */
const CANONICAL_ORIGIN = "https://ilwirsports.app";

export function authOrigin(): string {
  if (typeof window === "undefined") return CANONICAL_ORIGIN;
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) {
    return window.location.origin;
  }
  return CANONICAL_ORIGIN;
}
