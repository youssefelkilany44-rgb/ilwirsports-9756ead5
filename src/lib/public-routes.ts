/**
 * Public route allowlist — shared across auth-lapse, redirect guards, and
 * any other surface that needs to know "does this path require a session?".
 *
 * Rule of thumb: if a guest can legitimately land on the URL (marketing,
 * auth flows, jersey-QR landing), it belongs here. Everything else defaults
 * to "requires sign-in".
 */

/** Exact-match public paths (trailing slash tolerated). */
export const PUBLIC_ROUTES: readonly string[] = [
  "/",
  "/about",
  "/contact",
  "/privacy",
  "/terms",
  "/guidelines",
  "/markets",
  "/play",
  "/store",
  "/discover",
  "/sessions/map",
  "/host",
  "/elite",
  "/sports-malaysia",
  "/sports-app-malaysia",
  "/muslim-sports-app",
  "/find-sports-partner-malaysia",
  "/futsal-malaysia",
  "/badminton-malaysia",
  "/padel-malaysia",
  "/pickleball-malaysia",
  "/football-malaysia",
  "/futsal-kuala-lumpur",
  "/badminton-kuala-lumpur",
  "/football-kuala-lumpur",
  "/football-selangor",
  "/football-johor",
  "/badminton-petaling-jaya",
  "/padel-subang",
  "/cart",
  "/checkout",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/admin/login",
  "/admin/forgot-password",
  "/admin/reset-password",
];

/** Path prefixes that are always public (e.g. Supabase auth callback surfaces). */
export const PUBLIC_ROUTE_PREFIXES: readonly string[] = [
  "/auth",
  "/blog",
  "/sports",
  "/product",
  "/checkout",
];

function stripTrailingSlash(path: string): string {
  if (path.length > 1 && path.endsWith("/")) return path.slice(0, -1);
  return path;
}

export function isPublicRoute(pathname: string): boolean {
  const path = stripTrailingSlash(pathname);
  if (PUBLIC_ROUTES.includes(path)) return true;
  return PUBLIC_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}
