/**
 * Tracks the last non-admin app path (with query string) the user visited,
 * so that the admin "Back to app" affordance can return them to exactly
 * where they came from instead of always dropping them on "/".
 *
 * Recorded by RootComponent on every route change. Read by AdminShell.
 */
const KEY = "ilwir.lastAppPath";

function isAppPath(path: string): boolean {
  if (!path) return false;
  if (path.startsWith("/admin")) return false;
  if (path.startsWith("/login") || path.startsWith("/auth")) return false;
  return true;
}

export function recordAppPath(pathWithSearch: string) {
  if (typeof window === "undefined") return;
  if (!isAppPath(pathWithSearch)) return;
  try {
    sessionStorage.setItem(KEY, pathWithSearch);
  } catch {
    /* ignore */
  }
}

export function getLastAppPath(): string {
  if (typeof window === "undefined") return "/";
  try {
    const v = sessionStorage.getItem(KEY);
    return v && isAppPath(v) ? v : "/";
  } catch {
    return "/";
  }
}
