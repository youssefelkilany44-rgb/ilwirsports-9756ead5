/**
 * ILWIR SPORTS — premium URL & link architecture.
 *
 * Centralized constants + builders so the app NEVER ships:
 *   - UUIDs in shareable URLs
 *   - query-string IDs
 *   - cheap "?id=" referral links
 *   - inconsistent domains
 *
 * The canonical domain is https://ilwirsports.app. All share / OG / deep
 * link surfaces must build their URLs through these helpers, so a future
 * domain change is a one-line edit here.
 *
 * Internal navigation (TanStack `<Link to="...">`) still uses route paths
 * — these builders return absolute URLs for sharing, OG, deferred deep
 * links, and analytics attribution.
 */

export const APP_ORIGIN = "https://ilwirsports.app";
export const APP_BRAND = "ILWIR SPORTS";

/**
 * Premium top-level URL namespace. These short, human-readable prefixes
 * map onto the existing canonical app routes via alias redirects.
 */
export const PREMIUM_PATHS = {
  user: "/u",            // /u/yusuf
  session: "/session",   // /session/friday-futsal-kl
  club: "/club",         // /club/ikhlas-fc — singular canonical (alias of /clubs)
  clubLegacy: "/clubs",  // /clubs/<id> — legacy in-app route, still resolves
  join: "/join",         // /join/barakah-cup — premium join landing
  invite: "/invite",     // /invite/A7K9QX  — signed short code
  ref: "/ref",           // /ref/yusuf      — referral pickup
  deen: "/deen",         // /deen/quran-night
  store: "/store",       // /store/emerald-jersey
  host: "/host",         // /host           — host hub
  verify: "/verify",     // /verify/elite   — verification tier landing
  elite: "/elite",       // /elite          — premium membership teaser
  discover: "/discover",     // /discover is a real page (DiscoveryRails); self-canonical
  saved: "/saved",       // /saved
  privacy: "/privacy",
  terms: "/terms",
  guidelines: "/guidelines",
} as const;

function abs(path: string): string {
  return `${APP_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Absolute share URLs. Use these for `og:url`, native share sheets,
 * WhatsApp / Telegram / iMessage links, QR codes, and email CTAs.
 */
export const shareUrl = {
  user: (handle: string) => abs(`${PREMIUM_PATHS.user}/${handle}`),
  session: (slug: string) => abs(`${PREMIUM_PATHS.session}/${slug}`),
  club: (slug: string) => abs(`${PREMIUM_PATHS.club}/${slug}`),
  join: (slug: string) => abs(`${PREMIUM_PATHS.join}/${slug}`),
  invite: (code: string) => abs(`${PREMIUM_PATHS.invite}/${code.toUpperCase()}`),
  ref: (handle: string) => abs(`${PREMIUM_PATHS.ref}/${handle}`),
  deen: (slug: string) => abs(`${PREMIUM_PATHS.deen}/${slug}`),
  store: (slug: string) => abs(`${PREMIUM_PATHS.store}/${slug}`),
  elite: () => abs(PREMIUM_PATHS.elite),
  host: () => abs(PREMIUM_PATHS.host),
  verify: (tier: string) => abs(`${PREMIUM_PATHS.verify}/${tier}`),
  discover: () => abs(PREMIUM_PATHS.discover),
  privacy: () => abs(PREMIUM_PATHS.privacy),
  terms: () => abs(PREMIUM_PATHS.terms),
  guidelines: () => abs(PREMIUM_PATHS.guidelines),
  root: () => APP_ORIGIN,
  /**
   * Canonical session URL by raw id. Used ONLY as a fallback when no
   * slug has been claimed yet. Always returns the production origin so
   * we never leak sandbox / preview hosts (lovableproject.com etc.).
   */
  sessionById: (id: string) => abs(`/sessions/${id}`),
};

/**
 * Visibility, not access, drives the canonical share URL shape.
 *
 *   PUBLIC                    → `/join/<slug>`   — frictionless, social, viral
 *   PRIVATE / CLUB / UNLISTED → `/invite/<CODE>` — exclusive, curated, VIP
 *
 * The session's `access` selector (open / request-approval / private)
 * ONLY controls RSVP gating and the approval queue — it MUST NOT change
 * which URL we ship to users.
 */
export type SessionVisibility = "public" | "private" | "club" | "unlisted";

/** `/join/<slug>` — the canonical PUBLIC share URL. */
export function buildJoinUrl(slug: string): string {
  return abs(`${PREMIUM_PATHS.join}/${slug.trim()}`);
}

/** `/invite/<CODE>` — the canonical PRIVATE / CLUB / UNLISTED share URL. */
export function buildInviteUrl(code: string): string {
  return abs(`${PREMIUM_PATHS.invite}/${code.trim().toUpperCase()}`);
}

/**
 * Premium, shareable URL for a session, chosen by VISIBILITY.
 *
 * - `public`                    → `/join/<slug>` when a slug exists.
 * - `private` / `club` / `unlisted` → `/invite/<CODE>` when an invite
 *   code is supplied.
 *
 * Fallbacks (slug missing for public, invite code missing for the
 * gated tiers) degrade to `/sessions/<id>` so the URL is still
 * canonical-origin and shareable, never `window.location.origin` and
 * never a `?invite=` query token. Callers should fetch / mint an
 * invite for non-public sessions whenever possible.
 */
export function buildSessionShareUrl(input: {
  id: string;
  slug?: string | null;
  /** Session visibility — drives URL shape. Defaults to `public`. */
  visibility?: SessionVisibility | null;
  /** Short signed invite code (e.g. `A7K9QX-V8M3K2`) or long token. */
  inviteCode?: string | null;
}): string {
  const slug = (input.slug ?? "").trim();
  const code = (input.inviteCode ?? "").trim();
  const visibility = (input.visibility ?? "public") as SessionVisibility;

  if (visibility === "public") {
    if (slug) return buildJoinUrl(slug);
    return shareUrl.sessionById(input.id);
  }

  // private / club / unlisted — invite URL is canonical
  if (code) return buildInviteUrl(code);
  return shareUrl.sessionById(input.id);
}

/**
 * Premium, shareable URL for a session invite TOKEN. Routes through
 * `/invite/<TOKEN>` so the token lives in the path — never as a
 * `?invite=` query string. The token may be either:
 *   - a signed short code (`CODE-SIG`, see `invite-tokens.ts`), or
 *   - a long base64url `session_invites.token`.
 * Both are accepted by the `/invite/$code` route reader.
 */
export function buildSessionInviteShareUrl(token: string): string {
  return buildInviteUrl(token);
}


/**
 * Internal path builders for `<Link to>` etc. Identical to shareUrl but
 * relative — keeps app navigation domain-agnostic (works on preview,
 * staging, custom domains) while OG tags always use APP_ORIGIN.
 */
export const path = {
  user: (handle: string) => `${PREMIUM_PATHS.user}/${handle}`,
  session: (slug: string) => `${PREMIUM_PATHS.session}/${slug}`,
  club: (slug: string) => `${PREMIUM_PATHS.club}/${slug}`,
  join: (slug: string) => `${PREMIUM_PATHS.join}/${slug}`,
  invite: (code: string) => `${PREMIUM_PATHS.invite}/${code.toUpperCase()}`,
  ref: (handle: string) => `${PREMIUM_PATHS.ref}/${handle}`,
  deen: (slug: string) => `${PREMIUM_PATHS.deen}/${slug}`,
  store: (slug: string) => `${PREMIUM_PATHS.store}/${slug}`,
};

/** UUID v4 sniff — used to detect & rewrite legacy `/sessions/<uuid>` links. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function looksLikeUuid(v: string): boolean {
  return UUID_RE.test(v);
}
/** Shared UUID guard — use before dispatching any PostgREST request keyed by an id. */
export const isUUID = (v: unknown): v is string =>
  typeof v === "string" && UUID_RE.test(v);


/**
 * Generate a short signed-looking invite code (6 chars, alphanumeric).
 * Excludes confusing characters (0/O, 1/I/L). Pair with a signed token in
 * the next slice if cryptographic verification is required.
 */
const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function generateInviteCode(len = 6): string {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
  }
  return out;
}
