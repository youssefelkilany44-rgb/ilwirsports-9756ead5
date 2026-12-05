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

/** Flat sport-city hrefs that are not served are dropped; every other href (hubs, articles) passes. */
export function keepServedLink<T extends { href: string }>(link: T, sportSlugs: readonly string[]): boolean {
  const m = link.href.match(/^\/([a-z]+)-[a-z][a-z0-9-]*$/i);
  if (!m || !sportSlugs.includes(m[1].toLowerCase())) return true;
  return isServedSportCityHref(link.href);
}
