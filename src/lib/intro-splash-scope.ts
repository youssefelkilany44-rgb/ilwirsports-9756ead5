/**
 * Where the launch cinematic belongs.
 *
 * <IntroSplash /> mounts from the root layout, so it plays on EVERY first view
 * of a session — including a visitor who clicked an article in Google results
 * and lands on /blog/kl-padel-court-guide. They asked for a padel guide and
 * get four seconds of ILWIR branding first, on the surface under AdSense
 * review, where the bounce is measured.
 *
 * The cinematic is for arriving at the app. It is not for arriving at a
 * document. This is the list of "arrived at a document" paths — the crawlable
 * detail pages a search result points at. Everything else (the app root, the
 * tabs, login, the store) keeps the full sequence.
 */

/** Crawlable content detail surfaces — a search result's destination. */
const CONTENT_PREFIXES = [
  "/blog/",
  "/session/",
  "/club/",
  "/venues/",
  "/tournament/",
  "/sports/",
  "/country/",
];

/** `/en-my/...`, `/ms-my/...` and friends carry the same pages under a locale. */
const LOCALE_SEGMENT = /^\/[a-z]{2}-[a-z]{2}(?=\/)/;

/**
 * True when this path is a document someone navigated to on purpose, rather
 * than the app itself. Index pages (`/blog`, `/venues`) are browse surfaces
 * inside the app and keep the cinematic — only the detail pages below them
 * are search destinations, which is why every prefix ends in a slash.
 */
export function isContentLandingPath(pathname: string): boolean {
  const path = pathname.replace(LOCALE_SEGMENT, "") || "/";
  return CONTENT_PREFIXES.some((prefix) => path.startsWith(prefix));
}
