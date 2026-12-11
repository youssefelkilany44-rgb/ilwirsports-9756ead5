/**
 * Dead sport-city URL policy.
 *
 * Applies ONLY to a request the app has already answered 404 (see src/server.ts), so it can never
 * change a URL that currently returns 200. The 404 itself is still decided by parseSportCitySlug
 * and the route files; this module only decides what an already-dead URL should say instead.
 *
 *   R1  sport-city outside Malaysia (or not a recognised city)            -> 410 Gone
 *   R2  Malaysian city + sport with a live /sports/{sport} hub            -> 301 /sports/{sport}
 *       Malaysian city + sport without a live hub                         -> 410 Gone
 *   R3  locale-prefixed twin of a path that IS served unprefixed          -> 301 to that path
 *   R4  never a blanket 301 to the homepage or a single hub (soft 404)
 *   R5  localized pages that return 200 are never touched (the policy only sees 404s)
 */
import { SUPPORTED_CITY_SLUGS, SUPPORTED_SPORT_SLUGS } from "@/lib/seo-public.functions";
import { countryForLegacyCitySlug } from "@/lib/seo-i18n";

/** Sports a visitor could plausibly have been sent to. Anything else keeps its plain 404. */
const DEAD_URL_SPORTS: ReadonlySet<string> = new Set([...SUPPORTED_SPORT_SLUGS, "cricket", "rugby"]);

/** Sports that have a /sports/{sport} hub. The redirect is still verified live before it is sent. */
// Verified against the live site on 12 Dec 2026, not against a list: these are
// the /sports/{sport} hubs that answer 200. "running" and "volleyball" were in
// this set and 404, so a retired sport-city URL was redirected into a dead page
// instead of 410. "padel" answers 200 and was missing, so its retired city URLs
// 410'd instead of redirecting to a hub that exists.
export const HUB_SPORTS: ReadonlySet<string> = new Set([
  "football",
  "futsal",
  "basketball",
  "badminton",
  "pickleball",
  "padel",
]);

const LOCALE_SEGMENT = /^[a-z]{2}-[a-z]{2}$/i;
const SPORT_CITY_SEGMENT = /^([a-z]+)-([a-z][a-z0-9-]*)$/i;

export type DeadSportCityPath = {
  /** Locale segment such as "en-my", or null for an unprefixed path. */
  locale: string | null;
  sportSlug: string;
  citySlug: string;
  /** The path with the locale segment removed, e.g. "/futsal-kuala-lumpur". */
  unprefixedPath: string;
};

export function parseDeadSportCityPath(pathname: string): DeadSportCityPath | null {
  const clean = pathname.replace(/\/+$/, "");
  const parts = clean.split("/").filter(Boolean);
  let locale: string | null = null;
  let slug: string | undefined;
  if (parts.length === 1) {
    slug = parts[0];
  } else if (parts.length === 2 && LOCALE_SEGMENT.test(parts[0])) {
    locale = parts[0].toLowerCase();
    slug = parts[1];
  } else {
    return null;
  }
  const m = slug.toLowerCase().match(SPORT_CITY_SEGMENT);
  if (!m || !DEAD_URL_SPORTS.has(m[1])) return null;
  return { locale, sportSlug: m[1], citySlug: m[2], unprefixedPath: `/${m[1]}-${m[2]}` };
}

export function isMalaysianCitySlug(citySlug: string): boolean {
  return SUPPORTED_CITY_SLUGS.includes(citySlug) && countryForLegacyCitySlug(citySlug) === "MY";
}

/** What a dead sport-city URL should say once a locale twin has been ruled out. */
export function classifyDeadSportCity(p: Pick<DeadSportCityPath, "sportSlug" | "citySlug">):
  | { kind: "hub"; path: string }
  | { kind: "gone" } {
  if (isMalaysianCitySlug(p.citySlug) && HUB_SPORTS.has(p.sportSlug)) {
    return { kind: "hub", path: `/sports/${p.sportSlug}` };
  }
  return { kind: "gone" };
}

export function goneResponse(): Response {
  return new Response(
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"robots\" content=\"noindex\"><title>410 Gone | ILWIR SPORTS</title></head><body><h1>This page has been removed</h1><p><a href=\"/sports-malaysia\">Explore sports in Malaysia</a></p></body></html>",
    {
      status: 410,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "x-robots-tag": "noindex",
        "cache-control": "public, max-age=3600",
      },
    },
  );
}

export function movedResponse(location: string): Response {
  return new Response(null, {
    status: 301,
    headers: { location, "cache-control": "public, max-age=3600" },
  });
}

/**
 * Decide the response for a request that returned 404. `probe` fetches an internal path and returns
 * its status, used to confirm a redirect target answers 200 before sending anyone there.
 * Returns null when the URL is not a dead sport-city URL (the original 404 stays).
 */
export async function resolveDeadSportCity(
  pathname: string,
  probe: (path: string) => Promise<number>,
): Promise<Response | null> {
  const parsed = parseDeadSportCityPath(pathname);
  if (!parsed) return null;
  // R3: a locale-prefixed twin of an unprefixed page that is served.
  if (parsed.locale && (await probe(parsed.unprefixedPath)) === 200) {
    return movedResponse(parsed.unprefixedPath);
  }
  const decision = classifyDeadSportCity(parsed);
  if (decision.kind === "hub" && (await probe(decision.path)) === 200) {
    return movedResponse(decision.path);
  }
  return goneResponse();
}
