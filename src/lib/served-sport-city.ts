/**
 * Which flat /{sport}-{city} pages are really served. A page is served when it has its own route file
 * (src/routes/futsal-kuala-lumpur.tsx). The dynamic /$sportCity route is shadowed by /$locale, so a
 * whitelisted slug without a file answers 404 (and, since the dead-URL policy, 410 or a 301). Internal
 * links must only point at served pages. The set comes from the route files themselves, so adding a
 * route file adds the page here without a second list to keep in sync.
 */
const ROUTE_FILES = Object.keys(import.meta.glob("../routes/*-*.tsx"));

const SERVED = new Set<string>(
  ROUTE_FILES.map((f) => f.match(/\/([a-z]+-[a-z][a-z0-9-]*)\.tsx$/)?.[1]).filter((s): s is string => !!s),
);

export function isServedSportCitySlug(slug: string): boolean {
  return SERVED.has(slug.toLowerCase());
}

/** True for `/futsal-kuala-lumpur`-shaped hrefs that have a route file; false for dead ones. */
export function isServedSportCityHref(href: string): boolean {
  const m = href.match(/^\/([a-z]+-[a-z][a-z0-9-]*)$/i);
  return !!m && isServedSportCitySlug(m[1]);
}

/**
 * Internal links whose target route does not exist are dropped. The sportSlugs
 * argument is kept for call-site compatibility; isServedPath now decides from
 * the route files themselves, which also covers the two dead shapes that used
 * to slip through (/sports/<sport>/<cc>/<city> and /sports-<city>).
 */
export function keepServedLink<T extends { href: string }>(link: T, sportSlugs: readonly string[]): boolean {
  void sportSlugs;
  return isServedPath(link.href);
}

/**
 * Any internal href, judged against the routes that actually exist.
 *
 * Two shapes produced dead links (site-checks, 14 Dec 2026):
 *  - `/sports/<sport>/<country>/<city>` (e.g. /sports/basketball/sg/singapore).
 *    The router serves /sports/<sport> and /sports/<sport>/<city> only, so a
 *    third segment answers 404. sportCityPath emits that shape for any country
 *    that is not Malaysia.
 *  - `/sports-<city>` (e.g. /sports-petaling-jaya), built by a landing page that
 *    slugifies its own label ("Sports") as if it were a sport.
 *
 * Everything else passes: nested paths, query strings and flat pages with a
 * route file are untouched.
 */
export function isServedPath(href: string): boolean {
  const path = href.split(/[?#]/)[0];
  if (!path.startsWith("/")) return true;
  const sportsSegments = path.match(/^\/sports\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/);
  if (sportsSegments) {
    // A third segment is not a route.
    return !sportsSegments[3];
  }
  if (/^\/sports\/[^/]+\//.test(path)) return false;
  const flat = path.match(/^\/([a-z0-9]+(?:-[a-z0-9]+)+)$/i);
  if (!flat) return true;
  return isServedSportCitySlug(flat[1]);
}
