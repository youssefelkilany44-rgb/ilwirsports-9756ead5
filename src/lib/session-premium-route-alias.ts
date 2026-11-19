/**
 * Spec036 R216: safe plural session deep-link alias classification.
 *
 * /sessions/<uuid> stays the authenticated business authority. A public
 * /sessions/<slug> must route to the existing premium /session/<slug>
 * landing instead of returning a misleading 404.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,158}[a-z0-9])?$/;

export type SessionAliasKind = "uuid" | "premium_slug" | "invalid";
export function sessionAliasKind(param: string): SessionAliasKind {
  if (UUID.test(param)) return "uuid";
  if (SLUG.test(param)) return "premium_slug";
  return "invalid";
}

/** Only same-origin paths; never accept slash, percent escapes or arbitrary URLs. */
export function premiumSessionAliasPath(param: string, review = false): string | null {
  if (sessionAliasKind(param) !== "premium_slug") return null;
  return `/session/${param}${review ? "/review" : ""}`;
}
