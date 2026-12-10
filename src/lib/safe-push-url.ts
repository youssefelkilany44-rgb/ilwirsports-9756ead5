import { isSafeInternalPath } from "./redirect-allowlist";

/**
 * Where a push notification tap may send a user.
 *
 * Admins author campaign URLs, so an unrestricted value lets any admin (or a
 * hijacked admin session) push a fake sign-in page to every subscriber.
 * Allowed: an in-app path, or an https link on ilwirsports.app or one of its
 * subdomains. Everything else is rejected.
 */
const TRUSTED_HOST = "ilwirsports.app";

export function sanitizePushUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  const internalPath: boolean = isSafeInternalPath(value);
  if (internalPath) return value;
  if (value.length === 0 || value.length > 2048 || /\s/.test(value) || value.includes("\\")) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== "443") return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== TRUSTED_HOST && !host.endsWith(`.${TRUSTED_HOST}`)) return null;
  return value;
}
