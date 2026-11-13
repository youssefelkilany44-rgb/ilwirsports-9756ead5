import { isAdForbiddenRoute } from "@/lib/worship-privacy";
/**
 * Ads configuration boundary — the ONE place ads are switched on or off.
 *
 * Owner decision (2026-09-19): ads are NOT allowed to degrade the main app or
 * Store until real monetisation is enabled. `ADS_ENABLED=false` is the default
 * and must stay that way until the owner explicitly supplies AdSense publisher
 * configuration and asks for Phase 2.
 *
 * When ADS_ENABLED is false the app:
 *   - loads no AdSense ad script (neither SSR head tag nor runtime injection)
 *   - renders no ad slot
 *   - renders no ad consent banner
 *   - makes no advertising cookie/storage calls
 *
 * The flag is read isomorphically: server renders read `process.env.ADS_ENABLED`,
 * client code reads the Vite-exposed `VITE_ADS_ENABLED` (Vite only forwards
 * `VITE_`-prefixed vars into the client bundle, so a plain `ADS_ENABLED` would
 * be tree-shaken out of the browser). Either truthy-and-not-"false" value
 * enables ads; absence, empty, "false", "0", "no" all disable ads.
 *
 * This is a public feature flag, never a secret — the AdSense publisher id is
 * designed to appear in client markup. Real secrets (API keys, webhook salts)
 * are never read here.
 */
const FALSEY = new Set(["", "false", "0", "no", "off", "null", "undefined"]);

function readRaw(): string | undefined {
  // Server / Node runtime (Lovable Cloud functions, SSR, vitest node env).
  const serverVal =
    typeof process !== "undefined" && typeof process.env !== "undefined"
      ? process.env.ADS_ENABLED
      : undefined;
  if (serverVal !== undefined && serverVal !== "") return serverVal;
  // Client bundle (Vite inlines VITE_* at build time).
  const clientVal =
    typeof import.meta !== "undefined" &&
    typeof (import.meta as { env?: Record<string, unknown> }).env !== "undefined"
      ? ((import.meta as { env: Record<string, unknown> }).env.VITE_ADS_ENABLED as
          | string
          | undefined)
      : undefined;
  return clientVal;
}

export function adsEnabled(): boolean {
  const raw = readRaw();
  if (raw === undefined) return false;
  return !FALSEY.has(String(raw).trim().toLowerCase());
}

/**
 * 022 AD T106 (FR-057) — the AdSense REVIEW WINDOW.
 *
 * Google will not approve a site whose ad code it cannot see. Review mode loads
 * the AdSense loader site-wide so the crawler can verify ownership, while every
 * ad UNIT stays off (`adsAllowedOnRoute` is false), so no reader ever sees an
 * empty grey box and no ad request is made from a content surface.
 *
 * ADS_REVIEW_MODE / VITE_ADS_REVIEW_MODE = 1 turns it on. It is a public flag,
 * never a secret, and it is read isomorphically for the same reason ADS_ENABLED
 * is: Vite only inlines VITE_-prefixed vars.
 */
/** Pure policy for server/browser parity and production-default regression tests. */
export function resolveAdsReviewMode(
  serverValue: string | undefined,
  clientValue: string | undefined,
  production: boolean,
): boolean {
  const read = (value: string): boolean =>
    !FALSEY.has(String(value).trim().toLowerCase());
  if (serverValue !== undefined) return read(serverValue);
  if (clientValue !== undefined) return read(clientValue);
  return production;
}

export function adsReviewMode(): boolean {
  const serverVal =
    typeof process !== "undefined" && typeof process.env !== "undefined"
      ? process.env.ADS_REVIEW_MODE
      : undefined;
  // Owner re-enabled the AdSense REVIEW / verification loader on 2026-11-14;
  // this does NOT enable ad units or assert Google account approval.
  const clientVal =
    typeof import.meta !== "undefined" &&
    typeof (import.meta as { env?: Record<string, unknown> }).env !== "undefined"
      ? ((import.meta as { env: Record<string, unknown> }).env.VITE_ADS_REVIEW_MODE as
          | string
          | undefined)
      : undefined;
  // Vite rewrites import.meta.env.PROD at build time in both SSR and browser
  // bundles. Explicit env false wins; local dev/test still defaults OFF.
  return resolveAdsReviewMode(
    serverVal,
    clientVal,
    Boolean(
      typeof import.meta !== "undefined" &&
        (import.meta as { env?: { PROD?: boolean } }).env?.PROD,
    ),
  );
}

/**
 * May the AdSense LOADER be injected? True when ads are on, or during the review
 * window. Ad units use `adsAllowedOnRoute`, which stays false in review mode.
 */
export function adsenseLoaderAllowed(): boolean {
  return adsEnabled() || adsReviewMode();
}

/**
 * The AdSense publisher id. Only meaningful when adsEnabled(); kept here so the
 * day ads are switched on there is exactly one place to configure it.
 */
export function adsensePublisherId(): string {
  const fromEnv =
    typeof process !== "undefined" && typeof process.env !== "undefined"
      ? process.env.ADS_PUBLISHER_ID
      : undefined;
  if (fromEnv && String(fromEnv).trim()) return String(fromEnv).trim();
  const fromClient =
    typeof import.meta !== "undefined" &&
    typeof (import.meta as { env?: Record<string, unknown> }).env !== "undefined"
      ? ((import.meta as { env: Record<string, unknown> }).env.VITE_ADS_PUBLISHER_ID as
          | string
          | undefined)
      : undefined;
  if (fromClient && String(fromClient).trim()) return String(fromClient).trim();
  return "ca-pub-8601180242474373";
}

/**
 * 021 FR-041 — the single route gate for every ad surface.
 *
 * `adsEnabled()` answers "may this build serve ads at all"; this answers "may
 * THIS route serve them". Worship, private messaging, checkout, orders, library,
 * settings and admin must never load an ad SDK, slot or pixel, even when ads are
 * switched on globally. Both conditions are required.
 */
export function adsAllowedOnRoute(pathname: string | null | undefined): boolean {
  // Review mode never renders a unit: the loader is present so Google can verify
  // the site, but a unit would be an empty box for a reader.
  if (!adsEnabled() || adsReviewMode()) return false;
  return !isAdForbiddenRoute(pathname ?? "/");
}
