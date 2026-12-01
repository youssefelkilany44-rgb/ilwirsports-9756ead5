/**
 * 021 FR-041 / FR-042 — route policies for worship privacy and ad eligibility.
 * Pure path predicates. Locale-prefixed paths (`/ar/deen`) are matched after the prefix is stripped.
 */
import { isLocaleSegment } from "@/lib/locales";
const UI_LANGUAGES = new Set(["en", "ms", "ar", "id", "tr", "ur", "fr"]);

function stripLocale(pathname: string): string {
  const path = pathname.split(/[?#]/, 1)[0];
  const first = path.split("/")[1] ?? "";
  const p = UI_LANGUAGES.has(first.toLowerCase()) || isLocaleSegment(first)
    ? path.slice(first.length + 1) : path;
  return p === "" ? "/" : p;
}

/** Worship context: no analytics of any kind, no ads. */
export function isWorshipContext(pathname: string): boolean {
  const p = stripLocale(pathname);
  return p === "/deen" || p.startsWith("/deen/") || p === "/settings/barakah" || p.startsWith("/settings/barakah/");
}

const AD_FORBIDDEN: ReadonlyArray<RegExp> = [
  /^\/deen(\/|$)/,
  /^\/settings\/barakah(\/|$)/,
  /^\/dm(\/|$)/,
  /^\/chats(\/|$)/,
  /^\/sessions\/[^/]+\/(chat|dm|review|recap)(\/|$)/,
  /^\/session\/[^/]+\/review(\/|$)/,
  /^\/clubs\/[^/]+\/chat(\/|$)/,
  /^\/checkout(\/|$)/,
  /^\/orders(\/|$)/,
  /^\/library(\/|$)/,
  /^\/settings(\/|$)/,
  /^\/admin(\/|$)/,
];

/** Routes where no ad SDK, slot or pixel may load (FR-041). */
export function isAdForbiddenRoute(pathname: string): boolean {
  const p = stripLocale(pathname);
  return isWorshipContext(pathname) || AD_FORBIDDEN.some((re) => re.test(p));
}

/**
 * R165: Commerce conversion measurement routes (ViewContent, AddToCart, InitiateCheckout, Purchase).
 * Decoupled from AdSense display ads so Meta/TikTok conversion pixels never unmount on
 * `/checkout/success`, while worship (`/deen`), chat, settings, and admin routes stay 100% tracker-free.
 */
export function isCommerceConversionRoute(pathname: string): boolean {
  if (isWorshipContext(pathname)) return false;
  const p = stripLocale(pathname);
  return /^\/(store|product|cart|checkout|membership)(\/|$)/i.test(p);
}

/** AdSense ownership-code review is for editorial/public discovery, not private
 * play, joining, payment, account or commerce workflows (including localized URLs).
 * It never grants ad-unit permission: adsAllowedOnRoute remains the separate gate.
 */
export function isAdSenseVerificationRoute(pathname: string): boolean {
  if (isAdForbiddenRoute(pathname)) return false;
  const p = stripLocale(pathname);
  return !/^\/(sessions|session|store|cart|account|login|signin|sign-in|signup|sign-up|register|join|pay|payment|profile|bookings|my-sessions)(\/|$)/i.test(p);
}
