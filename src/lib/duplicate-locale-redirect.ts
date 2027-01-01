/**
 * Duplicate leading locale prefixes in URLs — /en-my/en-my, /ms-my/ms-my/store,
 * /ar-sa/en-my/store?x=1 — are crawler/link artefacts that answer 404 and show
 * up in Search Console (issue #639).
 *
 * collapseDuplicateLocalePrefix is the pure builder: given a pathname and its
 * query string it returns the target path + query with the duplicate leading
 * locale segments collapsed to the first one (keeping the rest of the path and
 * the query string untouched), or null when there is nothing to collapse.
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
  let localeCount = 0;
  while (localeCount < segments.length && isSupportedLocaleSegment(segments[localeCount])) {
    localeCount += 1;
  }
  if (localeCount < 2) return null;
  const collapsed = [segments[0].toLowerCase(), ...segments.slice(localeCount)];
  const target = `/${collapsed.join("/")}${trailingSlash ? "/" : ""}`;
  const query = search.startsWith("?") ? search : search ? `?${search}` : "";
  return `${target}${query}`;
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
