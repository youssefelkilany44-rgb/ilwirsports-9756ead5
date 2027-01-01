/**
 * Duplicate leading locale prefixes in URLs — /en-my/en-my, /ms-my/ms-my/store,
 * /ar-sa/en-my/store?x=1 — are crawler/link artefacts that answer 404 and show
 * up in Search Console (issue #639).
 *
 * The app serves locale roots only (/{locale}, e.g. /en-my, /ar-sa). Locale-
 * prefixed sub-routes such as /ms-my/store or /en-my/sessions answer 404
 * (verified live 1 Jan 2027), so collapsing /ms-my/ms-my/store to /ms-my/store
 * would only redirect a 404 to another 404. The builder therefore:
 *   - collapses a duplicated leading locale to the first locale when nothing
 *     follows it: /en-my/en-my -> /en-my
 *   - strips every leading locale prefix when a path follows it, landing on the
 *     unprefixed route: /ms-my/ms-my/store -> /store,
 *     /ar-sa/en-my/store?x=1 -> /store?x=1
 *
 * duplicateLocaleRedirect wraps it for the Worker: HTTP 301 with a Location
 * header, before any SSR work.
 */
import { ALL_LOCALES } from "@/lib/locales";

const SUPPORTED_LOCALE_SEGMENTS: ReadonlySet<string> = new Set(
  ALL_LOCALES.map((l) => l.code.toLowerCase()),
);

function isSupportedLocaleSegment(segment: string): boolean {
  return SUPPORTED_LOCALE_SEGMENTS.has(segment.toLowerCase());
}

export function collapseDuplicateLocalePrefix(
  pathname: string,
  search = "",
): string | null {
  if (!pathname.startsWith("/")) return null;
  const trailingSlash = pathname.length > 1 && pathname.endsWith("/");
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  if (!isSupportedLocaleSegment(segments[0])) return null;
  let localeCount = 0;
  while (localeCount < segments.length && isSupportedLocaleSegment(segments[localeCount])) {
    localeCount += 1;
  }
  if (localeCount < 2) return null;
  const rest = segments.slice(localeCount);
  const targetSegments = rest.length > 0 ? rest : [segments[0].toLowerCase()];
  const target = `/${targetSegments.join("/")}${trailingSlash ? "/" : ""}`;
  const query = search.startsWith("?") ? search : search ? `?${search}` : "";
  const result = `${target}${query}`;
  // Never redirect a URL to itself.
  if (result === `${pathname}${query}`) return null;
  return result;
}

export function duplicateLocaleRedirect(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }
  const target = collapseDuplicateLocalePrefix(url.pathname, url.search);
  if (!target) return null;
  return new Response(null, {
    status: 301,
    headers: {
      location: new URL(target, url.origin).toString(),
      "cache-control": "public, max-age=3600",
    },
  });
}
