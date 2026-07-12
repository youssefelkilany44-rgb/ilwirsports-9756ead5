/**
 * Tracks the last non-admin app path (with query string) the user visited,
 * so that the admin "Back to app" affordance can return them to exactly
 * where they came from instead of always dropping them on "/".
 *
 * - Never stores `/admin/*`, auth surfaces, or transient OAuth callbacks.
 * - Falls back to localStorage when sessionStorage is unavailable (Safari
 *   private mode, embedded webviews) and to a sane default (`/`) when both
 *   stores are empty.
 */
const KEY = "ilwir.lastAppPath";
const FALLBACK = "/";

const BLOCKED_PREFIXES = ["/admin", "/login", "/auth", "/oauth", "/__"];

function isMeaningfulAppPath(pathWithSearch: string): boolean {
  if (!pathWithSearch) return false;
  // Strip search/hash for prefix matching
  const path = pathWithSearch.split("?")[0].split("#")[0];
  if (!path.startsWith("/")) return false;
  // Reject protocol-relative URLs like "//evil.com/..." that would
  // navigate away from the origin.
  if (path.startsWith("//")) return false;
  if (BLOCKED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    return false;
  }
  return true;
}

function read(storage: Storage | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage: Storage | null, key: string, value: string) {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function getStores(): { session: Storage | null; local: Storage | null } {
  if (typeof window === "undefined") return { session: null, local: null };
  let session: Storage | null = null;
  let local: Storage | null = null;
  try {
    session = window.sessionStorage;
  } catch {
    session = null;
  }
  try {
    local = window.localStorage;
  } catch {
    local = null;
  }
  return { session, local };
}

export function recordAppPath(pathWithSearch: string) {
  if (typeof window === "undefined") return;
  if (!isMeaningfulAppPath(pathWithSearch)) return;
  const { session, local } = getStores();
  write(session, KEY, pathWithSearch);
  // Mirror to localStorage so a hard reload into /admin still has a target.
  write(local, KEY, pathWithSearch);
}

export function getLastAppPath(): string {
  if (typeof window === "undefined") return FALLBACK;
  const { session, local } = getStores();
  const candidates = [read(session, KEY), read(local, KEY)];
  for (const v of candidates) {
    if (v && isMeaningfulAppPath(v)) return v;
  }
  return FALLBACK;
}
