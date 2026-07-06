/**
 * Central gate for dev-only debug/diagnostic overlays.
 *
 * Renders debug tooling ONLY when:
 *   - the app is running in a dev build (`import.meta.env.DEV`), OR
 *   - the current URL includes `?debug=1`.
 *
 * Never expose raw event names, JSON, query keys, error codes, or timing
 * internals to the founder / staff in normal use.
 */
export function isDebugSurfaceVisible(): boolean {
  try {
    if (import.meta.env.DEV) return true;
  } catch {
    /* ignore */
  }
  if (typeof window === "undefined") return false;
  try {
    const sp = new URLSearchParams(window.location.search);
    return sp.get("debug") === "1";
  } catch {
    return false;
  }
}
